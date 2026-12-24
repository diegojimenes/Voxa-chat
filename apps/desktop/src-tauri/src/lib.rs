mod application;
mod domain;
mod infrastructure;
mod presentation;

pub fn run() {
    presentation::app::run();
}
