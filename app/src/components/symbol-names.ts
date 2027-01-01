// The app's icons: the iPhone's name for each (SF Symbols), and its twin in Android's Material Symbols font.
// A new icon needs a line here: TypeScript checks it. The codes are in node_modules/expo-symbols/build/android/symbols.json.
export const MATERIAL = {
  'arrow.counterclockwise': 0xe042, // replay
  camera: 0xe412, // photo_camera
  checklist: 0xe6b1, // checklist
  checkmark: 0xe5ca, // check
  'checkmark.circle': 0xe86c, // check_circle
  'checkmark.circle.fill': 0xe86c, // check_circle
  'exclamationmark.circle': 0xe000, // error
  'checkmark.seal.fill': 0xef76, // verified
  'chevron.left': 0xe5cb, // chevron_left
  'doc.text': 0xe873, // description
  eye: 0xe8f4, // visibility
  'lock.fill': 0xe897, // lock
  'pause.circle': 0xe1a2, // pause_circle
  'pause.fill': 0xe034, // pause
  'play.fill': 0xe037, // play_arrow
  'rectangle.portrait': 0xe3c5, // crop_portrait
  sofa: 0xe16b, // weekend
  'sparkle.magnifyingglass': 0xf4bc, // search_insights
  'speaker.slash.fill': 0xe04f, // volume_off
  'speaker.wave.2': 0xe050, // volume_up
  'speaker.wave.2.fill': 0xe050, // volume_up
  'sun.max': 0xe518, // light_mode
  timer: 0xe425, // timer
  viewfinder: 0xe3b5, // center_focus_weak
  xmark: 0xe5cd, // close
} as const;

export type SFSymbol = keyof typeof MATERIAL;
