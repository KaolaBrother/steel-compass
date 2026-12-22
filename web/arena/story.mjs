export const STORY_PLACES = Object.freeze(["chapter", "opening", "closing"]);

export function createStory({ scripts = {}, onScene = () => {} } = {}) {
  return {
    play(place, entry, done) {
      const scene = scripts[place]?.(entry) ?? null;
      if (scene === null) {
        done();
        return false;
      }
      onScene(place);
      scene(done);
      return true;
    },
  };
}
