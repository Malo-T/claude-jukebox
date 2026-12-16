// The helper ships with the plugin version it belongs to: take it from plugin.json, the one place it is bumped.
fn main() {
    let path = "../.claude-plugin/plugin.json";
    println!("cargo:rerun-if-changed={path}");
    let text = std::fs::read_to_string(path).expect("read plugin.json");
    let after = &text[text.find("\"version\"").expect("version in plugin.json") + 9..];
    let start = after.find('"').unwrap() + 1;
    let end = start + after[start..].find('"').unwrap();
    println!("cargo:rustc-env=JUKEBOX_VERSION={}", &after[start..end]);
}
