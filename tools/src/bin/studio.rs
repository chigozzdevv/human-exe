use human_tools::studio;
fn main() -> anyhow::Result<()> {
    let out = std::env::args_os().nth(1);
    studio::export(out.as_deref().map(std::path::Path::new))
}
#[test]
fn rebuilds_scene_geometry_and_motion() {
    studio::export(None).unwrap();
}
