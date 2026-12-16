// jukebox-smtc: drives the Windows media sessions (GSMTC) for jukebox. The contract is PROTOCOL.md.

use jukebox_smtc::belongs;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::Write;
use std::sync::mpsc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use windows::core::{Interface, HSTRING, PWSTR};
use windows::Foundation::TypedEventHandler;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Media::MediaPlaybackAutoRepeatMode as Repeat;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Media::Audio::{
    eMultimedia, eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume,
    MMDeviceEnumerator,
};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};

const PROTOCOL: u32 = 1;
const TICKS: i64 = 10_000_000; // WinRT times count 100 ns
const EPOCH_1601: i64 = 11_644_473_600; // seconds from 1601 (FILETIME) to 1970 (Unix)

struct Fail(&'static str, String);
type Res<T> = Result<T, Fail>;

impl From<windows::core::Error> for Fail {
    fn from(e: windows::core::Error) -> Self {
        Fail("failed", e.message().to_string())
    }
}

fn usage(msg: &str) -> Fail {
    Fail("usage", msg.to_string())
}

fn main() {
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok().ok() };
    let args: Vec<String> = std::env::args().skip(1).collect();
    let out = match run(&args) {
        Ok(v) => v,
        Err(Fail(code, message)) => {
            println!("{}", json!({ "error": { "code": code, "message": message } }));
            std::process::exit(1);
        }
    };
    println!("{out}");
}

fn run(args: &[String]) -> Res<Value> {
    let a: Vec<&str> = args.iter().map(String::as_str).collect();
    match a.as_slice() {
        ["version"] => Ok(json!({ "version": env!("JUKEBOX_VERSION"), "protocol": PROTOCOL })),
        ["list"] => Ok(json!({ "players": ids(&manager()?)?.into_iter().map(|id| json!({ "id": id })).collect::<Vec<_>>() })),
        ["watch"] => watch(),
        ["status", id] => status(&session(id)?, id),
        ["control", id, action] => control(&session(id)?, action),
        ["seek", id, secs] => {
            let s = session(id)?;
            let secs: f64 = secs.parse().map_err(|_| usage("seek takes seconds"))?;
            let start = s.GetTimelineProperties()?.StartTime()?.duration;
            done(s.TryChangePlaybackPositionAsync(start + (secs * TICKS as f64) as i64)?.join()?, id, "seek")?;
            Ok(json!({}))
        }
        ["shuffle", id, mode] => {
            let s = session(id)?;
            // Edge answers true to TryChangeShuffleActiveAsync and changes nothing: refuse what the app does not expose.
            let current = shuffle(&s)?.ok_or_else(|| Fail("unsupported", format!("{id} does not expose shuffle")))?;
            let on = match *mode {
                "on" => true,
                "off" => false,
                "toggle" => !current,
                _ => return Err(usage("shuffle takes on, off or toggle")),
            };
            done(s.TryChangeShuffleActiveAsync(on)?.join()?, id, "shuffle")?;
            Ok(json!({ "shuffle": on }))
        }
        ["repeat", id, mode] => {
            let s = session(id)?;
            let r = match *mode {
                "none" => Repeat::None,
                "track" => Repeat::Track,
                "playlist" => Repeat::List,
                _ => return Err(usage("repeat takes none, track or playlist")),
            };
            // Edge accepts the call and does nothing: trust only what the app announces.
            if !s.GetPlaybackInfo()?.Controls()?.IsRepeatEnabled()? {
                return Err(Fail("unsupported", format!("{id} does not expose repeat")));
            }
            done(s.TryChangeAutoRepeatModeAsync(r)?.join()?, id, "repeat")?;
            Ok(json!({ "repeat": mode }))
        }
        ["volume", id, level] => {
            session(id)?;
            let v: u32 = level.parse().ok().filter(|v| *v <= 100).ok_or_else(|| usage("volume takes 0 to 100"))?;
            let volumes = audio_volumes(id)?;
            if volumes.is_empty() {
                return Err(Fail("unsupported", format!("{id} has no audio session to set the volume of")));
            }
            for vol in &volumes {
                unsafe { vol.SetMasterVolume(v as f32 / 100.0, std::ptr::null())? };
            }
            Ok(json!({ "volume": v }))
        }
        _ => Err(usage("commands: version, list, status, control, seek, shuffle, repeat, volume, watch")),
    }
}

fn manager() -> Res<Manager> {
    Ok(Manager::RequestAsync()?.join()?)
}

// Every session once, the current one first; two windows of one app share an id.
fn ids(m: &Manager) -> Res<Vec<String>> {
    let mut seen = Vec::new();
    if let Ok(cur) = m.GetCurrentSession() {
        seen.push(cur.SourceAppUserModelId()?.to_string_lossy());
    }
    for s in m.GetSessions()? {
        let id = s.SourceAppUserModelId()?.to_string_lossy();
        if !seen.contains(&id) {
            seen.push(id);
        }
    }
    Ok(seen)
}

fn session(id: &str) -> Res<Session> {
    let want = HSTRING::from(id);
    for s in manager()?.GetSessions()? {
        if s.SourceAppUserModelId()? == want {
            return Ok(s);
        }
    }
    Err(Fail("offline", format!("no media session for {id}")))
}

fn done(ok: bool, id: &str, what: &str) -> Res<()> {
    if ok { Ok(()) } else { Err(Fail("unsupported", format!("{id} refused {what}"))) }
}

fn control(s: &Session, action: &str) -> Res<Value> {
    let op = match action {
        "toggle" => s.TryTogglePlayPauseAsync()?,
        "play" => s.TryPlayAsync()?,
        "pause" => s.TryPauseAsync()?,
        "next" => s.TrySkipNextAsync()?,
        "prev" => s.TrySkipPreviousAsync()?,
        _ => return Err(usage("control takes toggle, play, pause, next or prev")),
    };
    done(op.join()?, &s.SourceAppUserModelId()?.to_string_lossy(), action)?;
    Ok(json!({}))
}

fn shuffle(s: &Session) -> Res<Option<bool>> {
    let info = s.GetPlaybackInfo()?;
    if !info.Controls()?.IsShuffleEnabled()? {
        return Ok(None);
    }
    Ok(info.IsShuffleActive().and_then(|r| r.Value()).ok())
}

fn status(s: &Session, id: &str) -> Res<Value> {
    let info = s.GetPlaybackInfo()?;
    let state = match info.PlaybackStatus()? {
        Status::Playing => "playing",
        Status::Paused => "paused",
        _ => "stopped",
    };
    let props = s.TryGetMediaPropertiesAsync()?.join().ok();
    let text = |f: &dyn Fn() -> windows::core::Result<HSTRING>| f().ok().map(|h| h.to_string_lossy()).filter(|t| !t.is_empty());
    let (title, artist, album) = match &props {
        Some(p) => (text(&|| p.Title()), text(&|| p.Artist()), text(&|| p.AlbumTitle())),
        None => (None, None, None),
    };
    let tl = s.GetTimelineProperties()?;
    let start = tl.StartTime()?.duration;
    let duration = (tl.EndTime()?.duration - start).max(0);
    let mut position = tl.Position()?.duration - start;
    // Apps update the timeline now and then, not every second: carry it forward while playing.
    if state == "playing" {
        position += now_1601() - tl.LastUpdatedTime()?.universal_time;
    }
    if duration > 0 {
        position = position.min(duration);
    }
    let repeat = if info.Controls()?.IsRepeatEnabled()? {
        info.AutoRepeatMode().and_then(|r| r.Value()).ok().map(|r| match r {
            Repeat::Track => "track",
            Repeat::List => "playlist",
            _ => "none",
        })
    } else {
        None
    };
    let volume = audio_volumes(id)?.first().and_then(|v| unsafe { v.GetMasterVolume() }.ok()).map(|v| (v * 100.0).round() as u32);
    Ok(json!({
        "state": state, "title": title, "artist": artist, "album": album,
        "position": position.max(0) / TICKS, "duration": duration / TICKS,
        "shuffle": shuffle(s)?, "repeat": repeat, "volume": volume,
    }))
}

fn now_1601() -> i64 {
    let unix = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    (unix.as_secs() as i64 + EPOCH_1601) * TICKS + unix.subsec_nanos() as i64 / 100
}

// The mixer entries of the app behind a GSMTC id, on the default output device.
fn audio_volumes(id: &str) -> Res<Vec<ISimpleAudioVolume>> {
    let mut found = Vec::new();
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = devices.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
        let sessions = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)?.GetSessionEnumerator()?;
        for i in 0..sessions.GetCount()? {
            let Ok(ctl) = sessions.GetSession(i)?.cast::<IAudioSessionControl2>() else { continue };
            let pid = ctl.GetProcessId().unwrap_or(0);
            let ident = ctl.GetSessionIdentifier().map(|p| take(p)).unwrap_or_default();
            if pid != 0 && belongs(id, &exe_name(pid), &ident) {
                found.push(ctl.cast::<ISimpleAudioVolume>()?);
            }
        }
    }
    Ok(found)
}

fn exe_name(pid: u32) -> String {
    unsafe {
        let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return String::new() };
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(h);
        if !ok {
            return String::new();
        }
        let path = String::from_utf16_lossy(&buf[..len as usize]);
        path.rsplit('\\').next().unwrap_or_default().to_string()
    }
}

unsafe fn take(p: PWSTR) -> String {
    let s = p.to_string().unwrap_or_default();
    CoTaskMemFree(Some(p.0 as *const _));
    s
}

#[derive(PartialEq, Eq, Hash, Clone)]
enum Event {
    Players,
    State(String),
}

// Prints what PROTOCOL.md promises until stdout closes; a burst of events within 100 ms folds into one line each.
fn watch() -> Res<Value> {
    let m = manager()?;
    let (tx, rx) = mpsc::channel::<Event>();
    let t1 = tx.clone();
    m.SessionsChanged(&TypedEventHandler::new(move |_, _| {
        let _ = t1.send(Event::Players);
        Ok(())
    }))?;
    let t2 = tx.clone();
    m.CurrentSessionChanged(&TypedEventHandler::new(move |_, _| {
        let _ = t2.send(Event::Players);
        Ok(())
    }))?;
    let mut hooked = hook(&m, &tx)?;
    let mut stdout = std::io::stdout();
    loop {
        let Ok(first) = rx.recv() else { break };
        let mut batch = vec![first];
        while let Ok(e) = rx.recv_timeout(Duration::from_millis(100)) {
            batch.push(e);
        }
        let mut seen = HashSet::new();
        batch.retain(|e| seen.insert(e.clone()));
        if batch.contains(&Event::Players) {
            unhook(&hooked);
            hooked = hook(&m, &tx)?;
        }
        for e in batch {
            let line = match e {
                Event::Players => json!({ "event": "players" }),
                Event::State(id) => json!({ "event": "state", "id": id }),
            };
            if writeln!(stdout, "{line}").and_then(|_| stdout.flush()).is_err() {
                std::process::exit(0);
            }
        }
    }
    Ok(json!({}))
}

type Hooked = Vec<(Session, i64, i64)>;

fn hook(m: &Manager, tx: &mpsc::Sender<Event>) -> Res<Hooked> {
    let mut hooked = Vec::new();
    for s in m.GetSessions()? {
        let id = s.SourceAppUserModelId()?.to_string_lossy();
        let (t1, t2) = (tx.clone(), tx.clone());
        let id2 = id.clone();
        let a = s.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
            let _ = t1.send(Event::State(id.clone()));
            Ok(())
        }))?;
        let b = s.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
            let _ = t2.send(Event::State(id2.clone()));
            Ok(())
        }))?;
        hooked.push((s, a, b));
    }
    Ok(hooked)
}

fn unhook(hooked: &Hooked) {
    for (s, a, b) in hooked {
        let _ = s.RemoveMediaPropertiesChanged(*a);
        let _ = s.RemovePlaybackInfoChanged(*b);
    }
}
