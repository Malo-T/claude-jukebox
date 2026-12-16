// What builds and tests on any OS; main.rs holds the Windows calls.

// Win32 apps publish their exe name, with or without .exe (Spotify.exe, MSEdge); packaged ones Name_publisher!App, and their audio session
// identifier holds the install path WindowsApps\Name_version_arch__publisher.
pub fn belongs(id: &str, exe: &str, ident: &str) -> bool {
    let id = id.to_lowercase();
    let exe = exe.to_lowercase();
    if !exe.is_empty() && (id == exe || format!("{id}.exe") == exe) {
        return true;
    }
    let Some((family, _)) = id.split_once('!') else { return false };
    let Some((name, publisher)) = family.rsplit_once('_') else { return false };
    let ident = ident.to_lowercase();
    ident.contains(&format!("\\{name}_")) && ident.contains(&format!("__{publisher}"))
}

#[cfg(test)]
mod tests {
    use super::belongs;

    #[test]
    fn a_win32_app_matches_its_exe_name() {
        assert!(belongs("Spotify.exe", "spotify.exe", ""));
        assert!(!belongs("Spotify.exe", "chrome.exe", ""));
        assert!(belongs("MSEdge", "msedge.exe", ""));
    }

    #[test]
    fn a_packaged_app_matches_its_install_path() {
        let ident = r"{0.0.0.00000000}.{x}|\Device\HarddiskVolume3\Program Files\WindowsApps\Microsoft.ZuneMusic_11.2408.12.0_x64__8wekyb3d8bbwe\Microsoft.Media.Player.exe%b{00000000-0000-0000-0000-000000000000}";
        assert!(belongs("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "Microsoft.Media.Player.exe", ident));
        assert!(!belongs("Microsoft.ZuneVideo_8wekyb3d8bbwe!Microsoft.ZuneVideo", "Microsoft.Media.Player.exe", ident));
    }
}
