const ICONS = Object.freeze({
  heart: "M12 21 C7.2 16.6 3.5 13.6 3.5 9.4 C3.5 6.5 5.7 4.5 8.3 4.5 C9.9 4.5 11.1 5.3 12 6.6 C12.9 5.3 14.1 4.5 15.7 4.5 C18.3 4.5 20.5 6.5 20.5 9.4 C20.5 13.6 16.8 16.6 12 21 Z",
  tank: "M4 4 h4 v16 H4 Z M16 4 h4 v16 h-4 Z M8.5 6 h7 v12 h-7 Z M10 9.5 h4 v5 h-4 Z M10.7 1 h2.6 V6 h-2.6 Z",
  "enemy-tank":
    "M4.5 16.5 h15 v1 a2.6 2.6 0 0 1 -2.6 2.6 H7.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M4 12.5 h13 v4 H4 Z M8.5 12.5 v-1.8 a3.5 3.5 0 0 1 7 0 v1.8 Z M15.5 10.4 h5.8 v1.8 h-5.8 Z",
  shield: "M12 2 L20 5.2 V11 C20 16.4 16.7 20.3 12 22 C7.3 20.3 4 16.4 4 11 V5.2 Z",
  "rapid-fire": "M13.5 2 L5.5 13.8 h4.6 l-1.3 8.2 L18.5 10.2 h-4.8 Z",
  snowflake:
    "M11 3 h2 v18 h-2 Z M19.29 6.63 L20.29 8.37 L4.71 17.37 L3.71 15.63 Z M4.71 6.63 L3.71 8.37 L19.29 17.37 L20.29 15.63 Z M10.5 10.5 h3 v3 h-3 Z",
  "heavy-shell":
    "M10.5 21 V8.5 L12 4 L13.5 8.5 V21 Z M4.5 21 v-8.5 L6 8 L7.5 12.5 V21 Z M16.5 21 v-8.5 L18 8 L19.5 12.5 V21 Z",
  shell: "M7.5 15 V9.5 C7.5 6 9.5 3 12 1.5 C14.5 3 16.5 6 16.5 9.5 V15 Z M7.5 16.5 h9 V19 h-9 Z M6.5 19.8 h11 v2.7 h-11 Z",
  fortify:
    "M12 1.5 L14 4 L20 2.5 L18 6 L21 8 L14 9 L13 11 L13 13.5 H11 V11 L10 9 L3 8 L6 6 L4 2.5 L10 4 Z M2 22.5 V11.5 H5.5 V15 H8.5 V13 H10 V15 H14 V13 H15.5 V15 H18.5 V11.5 H22 V22.5 Z",
  turret: "M3 19.5 h18 V22.5 H3 Z M7.5 14.5 h9 L18 19 H6 Z M8 7 h9.5 v7 H8 Z M17.5 8 H23 v1.7 h-5.5 Z M17.5 11.2 H23 v1.7 h-5.5 Z M5 8.5 h2.5 v4 H5 Z M10.5 4 h4 V6.5 h-4 Z",
  missile: "M10 8 C10 4.6 11 3 12 1.5 C13 3 14 4.6 14 8 V15 h-4 Z M10 14.5 L6.5 18 V21.5 H10 Z M14 14.5 L17.5 18 V21.5 H14 Z",
  bomber:
    "M12 2 L14 7.8 L21.5 11.5 L14.2 13 L14.7 17.3 L17.8 19.5 L12 18.4 L6.2 19.5 L9.3 17.3 L9.8 13 L2.5 11.5 L10 7.8 Z",
  crown: "M3 7 L8 11 L12 3.5 L16 11 L21 7 L19 20 H5 Z",
  star: "M12 2.5 L14.6 8.7 L21.2 9.5 L16.4 13.9 L17.8 20.4 L12 17 L6.2 20.4 L7.6 13.9 L2.8 9.5 L9.4 8.7 Z",
  clock:
    "M12 2 A10 10 0 1 0 12 22 A10 10 0 1 0 12 2 Z M12 4.5 A7.5 7.5 0 1 1 12 19.5 A7.5 7.5 0 1 1 12 4.5 Z M11 6.5 h2 V13 h-2 Z M13 11 h4.5 v2 h-4.5 Z",
  lock: "M4.5 10.5 h15 V21.5 h-15 Z M7 10 V6.8 a5 5 0 0 1 10 0 V10 h-2.6 V7 a2.4 2.4 0 1 0 -4.8 0 V10 Z",
  pause: "M6 4 h4 v16 H6 Z M14 4 h4 v16 h-4 Z",
  play: "M6 4 L20 12 L6 20 Z",
  "sound-on":
    "M3 9 h4 L12 4 v16 L7 15 H3 Z M15.2 8.2 a5 5 0 0 1 0 7.6 l-1.4 -1.4 a3 3 0 0 0 0 -4.8 Z M17.4 5.4 a8.6 8.6 0 0 1 0 13.2 l-1.4 -1.4 a6.3 6.3 0 0 0 0 -10.4 Z",
  "sound-off":
    "M3 9 h4 L12 4 v16 L7 15 H3 Z M15.6 9.4 l1.9 1.9 l1.9 -1.9 l1.4 1.4 l-1.9 1.9 l1.9 1.9 l-1.4 1.4 l-1.9 -1.9 l-1.9 1.9 l-1.4 -1.4 l1.9 -1.9 l-1.9 -1.9 Z",
  retry: "M12 2 l5 4.5 -5 4.5 V8.2 a6.3 6.3 0 1 0 6.3 6.1 h2.5 A8.8 8.8 0 1 1 12 3.6 Z",
  home: "M12 3 L21 11 h-2.5 v9 h-4 v-5.5 h-5 V20 h-4 v-9 H3 Z",
  arrow: "M4 10 h9 V5.5 L21 12 L13 18.5 V14 H4 Z",
  "enemy-fast": "M7 16.5 h13 v1 a2.6 2.6 0 0 1 -2.6 2.6 H9.6 a2.6 2.6 0 0 1 -2.6 -2.6 Z M8 13.5 h9 L20 16.5 H7 Z M10 13.5 l1.5 -2.5 h3.5 l1 2.5 Z M15.5 11.6 h6 v1.2 h-6 Z M1 12 h5 v1.4 H1 Z M2.5 15 h3.5 v1.4 H2.5 Z M1 18 h4.5 v1.4 H1 Z",
  "enemy-power": "M4.5 16.5 h15 v1 a2.6 2.6 0 0 1 -2.6 2.6 H7.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M4 12.5 h13 v4 H4 Z M8 12.5 V9 h7 v3.5 Z M15 9.2 h5.5 v3 H15 Z M20.5 7.8 H23 v5.8 h-2.5 Z",
  "enemy-armor": "M2.5 15 h19 v2.5 a2.6 2.6 0 0 1 -2.6 2.6 H5.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M3.5 11 h17 v4 h-17 Z M7 11 V6 h9 v5 Z M16 7.5 h6 v2 h-6 Z",
  "enemy-mortar": "M4.5 16.5 h15 v1 a2.6 2.6 0 0 1 -2.6 2.6 H7.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M4 12.5 h13 v4 H4 Z M7.5 12.5 V11 h8 v1.5 Z M9.5 11 L15.5 3 L19 5.6 L13.5 11 Z",
  "enemy-rail": "M4.5 16.5 h15 v1 a2.6 2.6 0 0 1 -2.6 2.6 H7.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M4 12.5 h13 v4 H4 Z M7 12.5 V8.5 h7 v4 Z M14 8.2 h9 v1.3 h-9 Z M14 11 h9 v1.3 h-9 Z M17 6.5 h1.5 V13 H17 Z",
  "enemy-bulwark": "M2.5 16.5 h14 v1 a2.6 2.6 0 0 1 -2.6 2.6 H5.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M2 12.5 h13 v4 H2 Z M5 12.5 v-1.8 a3.5 3.5 0 0 1 7 0 v1.8 Z M18 5 h4 v15 h-4 Z",
  "enemy-sapper": "M4.5 16.5 h12 v1 a2.6 2.6 0 0 1 -2.6 2.6 H7.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M4 12.5 h11 v4 H4 Z M7 12.5 v-1.6 a3 3 0 0 1 6 0 v1.6 Z M16.5 11 L21 9 V20 L16.5 18 Z M4 8 h2 v3.5 H4 Z M4 5.5 h2 v1.5 H4 Z",
  "enemy-aegis": "M4.5 17 h15 v0.8 a2.4 2.4 0 0 1 -2.4 2.4 H6.9 a2.4 2.4 0 0 1 -2.4 -2.4 Z M5 13.5 h14 v3 H5 Z M8.5 13.5 V11 h7 v2.5 Z M2 13 A10 10 0 0 1 22 13 h-1.9 A8.1 8.1 0 0 0 3.9 13 Z M12 6.4 a1.9 1.9 0 1 0 0.1 0 Z",
  "enemy-hauler": "M1.5 5.5 h12.5 v9.5 H1.5 Z M15.2 8 h4 L22.5 12 V15 h-7.3 Z M3.4 17.6 a2.4 2.4 0 1 1 4.8 0 a2.4 2.4 0 1 1 -4.8 0 Z M15.6 17.6 a2.4 2.4 0 1 1 4.8 0 a2.4 2.4 0 1 1 -4.8 0 Z",
  "enemy-command": "M3 11.5 h10.5 L17 14 h4 v3.4 H3 Z M3.6 19.2 a2.3 2.3 0 1 1 4.6 0 a2.3 2.3 0 1 1 -4.6 0 Z M14.8 19.2 a2.3 2.3 0 1 1 4.6 0 a2.3 2.3 0 1 1 -4.6 0 Z M4.6 1 h1.7 v10.5 H4.6 Z M6.3 1.6 h9.6 l-2.6 2.6 L15.9 6.8 H6.3 Z",
  "enemy-transport": "M7.6 5 h11.6 L22.5 9.5 V15 H7.6 Z M6.3 5.6 V14.8 L2.6 19.8 H0.4 Z M7.6 16.4 h14.9 v0.7 a2.7 2.7 0 0 1 -2.7 2.7 H10.3 a2.7 2.7 0 0 1 -2.7 -2.7 Z",
  "enemy-drone-truck": "M1.5 12.4 H14 V15 H1.5 Z M15.2 8 h4 L22.5 12 V15 h-7.3 Z M3.4 17.6 a2.4 2.4 0 1 1 4.8 0 a2.4 2.4 0 1 1 -4.8 0 Z M15.6 17.6 a2.4 2.4 0 1 1 4.8 0 a2.4 2.4 0 1 1 -4.8 0 Z M2 8.4 h5.2 v2.8 H2 Z M8.6 8.4 h5.2 v2.8 H8.6 Z M0.8 3 h6 v1.3 H4.6 V6.6 H3 V4.3 H0.8 Z M8.2 1 h6 v1.3 H12 V4.6 h-1.6 V2.3 H8.2 Z",
  "enemy-copter": "M2 3.4 h20 v1.7 h-9.1 V7.2 h2.4 a6.4 6 0 0 1 6.4 6 v1.6 a1.6 1.6 0 0 1 -1.6 1.6 H12.4 a3.4 3.4 0 0 1 -3.2 -2.3 L8.6 12 H3.6 v2.2 H1.6 V7.2 h2 v2.2 h7.5 V5.1 H2 Z M16 9.2 v3.4 h3.7 a4.4 4.4 0 0 0 -3.7 -3.4 Z M10 18.9 h10.4 v1.7 H10 Z M12.2 16.4 h1.5 v2.6 h-1.5 Z M17 16.4 h1.5 v2.6 H17 Z",
  "enemy-truck": "M1.5 14.8 V9 a6.1 5 0 0 1 12.2 0 v5.8 Z M14.9 7.6 h4 L22.5 11.6 v3.2 h-7.6 Z M3.4 17.6 a2.4 2.4 0 1 1 4.8 0 a2.4 2.4 0 1 1 -4.8 0 Z M15.6 17.6 a2.4 2.4 0 1 1 4.8 0 a2.4 2.4 0 1 1 -4.8 0 Z",
  "enemy-ram": "M2.5 16.5 h14 v1 a2.6 2.6 0 0 1 -2.6 2.6 H5.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M2 13 h13 v3.5 H2 Z M17 12 L22.5 16 L17 20 Z M4 6.5 h3.4 V13 H4 Z M9 6.5 h3.4 V13 H9 Z M7.4 1.5 h1.6 v3.6 H7.4 Z M4.4 2.6 L5.6 1.8 L7 4.6 L5.9 5.2 Z M12 2.6 L10.8 1.8 L9.4 4.6 L10.5 5.2 Z",
  "enemy-mender": "M4.5 16.5 h15 v1 a2.6 2.6 0 0 1 -2.6 2.6 H7.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M4 12.5 h16 v4 H4 Z M10.6 2 h2.8 v2.9 h2.9 v2.8 h-2.9 v2.9 h-2.8 V7.7 H7.7 V4.9 h2.9 Z",
  "enemy-train": "M2.5 8.5 h11 V4 H22 v12 H2.5 Z M15.5 6 v3.6 h4.5 V6 Z M4.5 3.5 h3.4 v5 H4.5 Z M2.5 16 L0.8 19.6 H5 Z M6 18.6 a2.4 2.4 0 1 1 4.8 0 a2.4 2.4 0 1 1 -4.8 0 Z M12 18.6 a2.4 2.4 0 1 1 4.8 0 a2.4 2.4 0 1 1 -4.8 0 Z M18 18.6 a2.2 2.2 0 1 1 4.4 0 a2.2 2.2 0 1 1 -4.4 0 Z",
  "enemy-boss": "M4.5 16.5 h15 v1 a2.6 2.6 0 0 1 -2.6 2.6 H7.1 a2.6 2.6 0 0 1 -2.6 -2.6 Z M4 12.5 h13 v4 H4 Z M8.5 12.5 v-1 h7 v1 Z M6 4 L9 6.5 L12 2 L15 6.5 L18 4 L17 10 H7 Z M17 11 h6 v1.5 h-6 Z",
  "speed": "M3 5 L11 12 L3 19 v-4.5 L5.5 12 L3 9.5 Z M12 5 L21 12 L12 19 v-4.5 L14.5 12 L12 9.5 Z",
  "lob": "M3 21 C3 9 8 4 12 4 C16.5 4 19.5 8 20 13 h2.5 L18.7 19 L15 13 h2.8 C17.4 9 15 6.3 12 6.3 C9.5 6.3 5.4 10 5.4 21 Z",
  "beam": "M2 10.5 h13 v3 H2 Z M15 5 L17.5 10 L22.5 12 L17.5 14 L15 19 L16 12 Z M3 6.5 h8 V8 H3 Z M3 16 h8 v1.5 H3 Z",
  "front-shield": "M15 3 L21 5.5 v13 L15 21 Z M2 10.5 h6 V7 l5.5 5 L8 17 v-3.5 H2 Z",
  "sun": "M12 7 a5 5 0 1 0 0.1 0 Z M11 1 h2 v4 h-2 Z M11 19 h2 v4 h-2 Z M1 11 h4 v2 H1 Z M19 11 h4 v2 h-4 Z M3.5 5 L5 3.5 L8 6.5 L6.5 8 Z M16 17.5 L17.5 16 L20.5 19 L19 20.5 Z M16 6.5 L19 3.5 L20.5 5 L17.5 8 Z M3.5 19 L6.5 16 L8 17.5 L5 20.5 Z",
  "sunrise": "M5 18 a7 7 0 0 1 14 0 Z M2 19.5 h20 v2 H2 Z M12 2 L16 7 h-3 v3 h-2 V7 H8 Z",
  "sunset": "M5 18 a7 7 0 0 1 14 0 Z M2 19.5 h20 v2 H2 Z M11 2 h2 v3 h3 L12 10 L8 5 h3 Z",
  "cloud": "M7 19 a5 5 0 0 1 -0.5 -9.9 a6 6 0 0 1 11.3 0.9 a4.5 4.5 0 0 1 -0.8 9 Z",
  "moon": "M14 3 a9.5 9.5 0 1 0 7 14.5 a8 8 0 0 1 -7 -14.5 Z",
  "flame": "M12 2 C14 7 19 9 19 15 a7 7 0 0 1 -14 0 C5 11 7.5 9.5 8.5 7 C9.5 9 10 10 11 10.5 C12 8 11 5 12 2 Z",
  "dpad": "M9 3 h6 v6 h6 v6 h-6 v6 H9 v-6 H3 V9 h6 Z",
  "joystick": "M12 1.5 a10.5 10.5 0 1 0 0.1 0 Z M12 3.8 a8.2 8.2 0 1 1 -0.1 0 Z M12 7.5 a4.5 4.5 0 1 0 0.1 0 Z",
  "warning": "M12 1.8 L22.5 20.5 H1.5 Z M12 6.4 L5.8 18 H18.2 Z M10.8 9.5 h2.4 l-0.4 5 h-1.6 Z M10.7 15.2 h2.6 v2.2 h-2.6 Z",
  "map": "M3 5 L9 3 v16 L3 21 Z M10 3 l4 2 v16 l-4 -2 Z M15 5 l6 -2 v16 l-6 2 Z",
  medal: "M8 2 h8 l-2.2 6.5 a6 6 0 0 1 2.2 4.6 a6 6 0 1 1 -8 0 A6 6 0 0 1 10.2 8.5 Z M12 9.5 l1.2 2.4 l2.6 0.4 l-1.9 1.9 l0.5 2.6 L12 15.6 L9.6 16.8 L10.1 14.2 L8.2 12.3 L10.8 11.9 Z",
  "medal-empty": "M8 2 h8 l-2.2 6.5 a6 6 0 0 1 2.2 4.6 a6 6 0 1 1 -8 0 A6 6 0 0 1 10.2 8.5 Z M12 9 a4.1 4.1 0 1 0 0.1 0 Z",
  "medal-secret": "M8 2 h8 l-2.2 6.5 a6 6 0 0 1 2.2 4.6 a6 6 0 1 1 -8 0 A6 6 0 0 1 10.2 8.5 Z M12 8.9 a4.2 4.2 0 1 0 0.1 0 Z M12 10.2 a1.6 1.6 0 0 1 0.9 2.9 L13.4 15.8 h-2.8 L11.1 13.1 A1.6 1.6 0 0 1 12 10.2 Z",
  mirror: "M10.5 2 h3 v20 h-3 Z M2 4.5 L8 12 L2 19.5 Z M22 4.5 L16 12 L22 19.5 Z",
  drone:
    "M2 5 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 Z M16 5 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 Z M2 19 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 Z M16 19 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 Z M4.3 5.7 L5.7 4.3 L19.7 18.3 L18.3 19.7 Z M18.3 4.3 L19.7 5.7 L5.7 19.7 L4.3 18.3 Z M9 9 h6 v6 h-6 Z",
  laser: "M1.5 8.5 h7 v7 h-7 Z M8.5 11 h14 v2 h-14 Z M10 6 h1.6 v3.5 H10 Z M10 14.5 h1.6 V18 H10 Z M14 7 h1.6 v2.5 H14 Z M14 14.5 h1.6 V17 H14 Z",
  rocket: "M10 15 V7 C10 4.5 11 2.8 12 1.5 C13 2.8 14 4.5 14 7 V15 Z M10 10 L6.5 14.5 V17 L10 15 Z M14 10 L17.5 14.5 V17 L14 15 Z M10.3 16 h3.4 L12 22.5 Z",
  grenade: "M5 14 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0 Z M10 4.5 h4 V7.5 h-4 Z M14 4.5 L19.5 2.5 v1.9 L14 6.4 Z",
  "aim": "M12 4 a8 8 0 1 0 0.1 0 Z M12 6.4 a5.6 5.6 0 1 1 -0.1 0 Z M10.9 1 h2.2 v6.4 h-2.2 Z M10.9 16.6 h2.2 V23 h-2.2 Z M1 10.9 h6.4 v2.2 H1 Z M16.6 10.9 H23 v2.2 h-6.4 Z M12 10 a2 2 0 1 0 0.1 0 Z",
  "wrench": "M20.6 5.4 L17 9 L14.8 6.8 L18.4 3.2 A5.6 5.6 0 0 0 11.2 10.3 L3.2 18.3 a2 2 0 0 0 0 2.8 l0.6 0.6 a2 2 0 0 0 2.8 0 L14.6 13.7 A5.6 5.6 0 0 0 20.6 5.4 Z",
  "anvil": "M2 6 H6.5 V5 H22 C21.6 8.6 18.6 10.4 15.6 10.8 C15.4 13 16.4 14.6 18.4 15.4 V19.5 H6.4 V15.4 C8.4 14.6 9.4 13 9.2 10.8 C5 10.6 2.6 9 2 6 Z",
  "chain-blast": "M8.6 7 L10 11.3 L14 9.2 L11.9 13.2 L16.2 14.6 L11.9 16 L14 20 L10 17.9 L8.6 22.2 L7.2 17.9 L3.2 20 L5.3 16 L1 14.6 L5.3 13.2 L3.2 9.2 L7.2 11.3 Z M20 1.4 L20.1 4.4 L23.1 4.2 L20.8 6.2 L22.8 8.4 L19.8 7.8 L19.3 10.7 L17.9 8.1 L15.3 9.5 L16.6 6.8 L13.8 5.6 L16.7 4.9 L15.9 2 L18.3 3.8 Z M20.6 14.7 L20.9 16.6 L22.8 16.6 L21.4 17.9 L22.2 19.6 L20.4 18.9 L19.4 20.5 L19.1 18.6 L17.2 18.6 L18.6 17.3 L17.8 15.6 L19.6 16.3 Z",
  magnet: "M4 2 h5 v3 H4 Z M15 2 h5 v3 h-5 Z M4 6.5 h5 V13 a3 3 0 0 0 6 0 V6.5 h5 V13 a8 8 0 0 1 -16 0 Z",
  "cracked-shield": "M11.4 2.2 L4 5.2 V11 C4 16.2 7 20 10.8 21.6 L9.2 15.4 L12.4 12.6 L9.4 8.6 Z M13.4 2.5 L20 5.2 V11 C20 16.4 16.7 20.3 12.9 21.7 L11.6 16.2 L15 13.2 L11.8 9 Z",
  flank: "M2 4 h3.2 v16 H2 Z M10.8 4 H14 v16 h-3.2 Z M6 6.5 h4 v11 H6 Z M23 10.4 h-3.8 V7 L15 12 L19.2 17 v-3.4 H23 Z",
  "spare-rack": "M2.4 17 V9 C2.4 6.4 3.6 4.2 5 2.8 C6.4 4.2 7.6 6.4 7.6 9 V17 Z M9 17 V9 C9 6.4 10.2 4.2 11.6 2.8 C13 4.2 14.2 6.4 14.2 9 V17 Z M17.4 5.5 h2.6 v3 h3 v2.6 h-3 v3 h-2.6 v-3 h-2.4 V8.5 h2.4 Z M2 18.6 h20 V21.6 H2 Z",
  "side-by-side": "M1.5 7 h2.6 v14 H1.5 Z M7.9 7 h2.6 v14 H7.9 Z M4.7 9 h2.6 v10 H4.7 Z M5.3 3 h1.4 v6 H5.3 Z M13.5 7 h2.6 v14 h-2.6 Z M19.9 7 h2.6 v14 h-2.6 Z M16.7 9 h2.6 v10 h-2.6 Z M17.3 3 h1.4 v6 h-1.4 Z",
  salvage: "M12 2 l5 4.5 -5 4.5 V8.2 a6.3 6.3 0 1 0 6.3 6.1 h2.5 A8.8 8.8 0 1 1 12 3.6 Z M10.9 11.4 h2.2 v2 h2 v2.2 h-2 v2 h-2.2 v-2 h-2 v-2.2 h2 Z",
  shockwave: "M12 9 a3 3 0 1 0 0.1 0 Z M16.2 7 a7 7 0 0 1 0 10 l-1.6 -1.6 a4.8 4.8 0 0 0 0 -6.8 Z M19.4 3.8 a11.6 11.6 0 0 1 0 16.4 l-1.6 -1.6 a9.3 9.3 0 0 0 0 -13.2 Z M7.8 7 a7 7 0 0 0 0 10 l1.6 -1.6 a4.8 4.8 0 0 1 0 -6.8 Z M4.6 3.8 a11.6 11.6 0 0 0 0 16.4 l1.6 -1.6 a9.3 9.3 0 0 1 0 -13.2 Z",
  morale: "M12 2.5 L20.5 9.5 V13.5 L12 6.8 L3.5 13.5 V9.5 Z M12 10.5 L20.5 17.5 V21.5 L12 14.8 L3.5 21.5 V17.5 Z",
});

export const PICKUP_ICONS = Object.freeze({
  shield: "shield",
  "rapid-fire": "rapid-fire",
  "support-charge": "missile",
  freeze: "snowflake",
  "extra-life": "heart",
  repair: "fortify",
  "heavy-shell": "heavy-shell",
  "beacon-ward": "fortify",
});

export const CARD_ICONS = Object.freeze({
  "ap-core": "shell",
  "he-shells": "heavy-shell",
  "double-tap": "rapid-fire",
  "bank-shot": "lob",
  "tuned-engine": "speed",
  "wide-tracks": "tank",
  "fast-traverse": "retry",
  "side-skirts": "shield",
  "repair-drone": "drone",
  "reactive-plate": "front-shield",
  mines: "grenade",
  demolition: "flame",
  "tower-watch": "missile",
  "turret-kit": "turret",
  "chain-blast": "chain-blast",
  magnet: "magnet",
  "last-stand": "cracked-shield",
  ignite: "flame",
  flank: "flank",
  "spare-rack": "spare-rack",
  "side-by-side": "side-by-side",
  salvage: "salvage",
  "shock-call": "shockwave",
  morale: "morale",
});

export function medalIcon(medal) {
  if (medal?.earned === true) return "medal";
  return medal?.secret === true ? "medal-secret" : "medal-empty";
}

export const ICON_NAMES = Object.freeze(Object.keys(ICONS));

export function iconPath(name) {
  return ICONS[name] ?? null;
}

export function iconSvg(name, size = 24) {
  const d = iconPath(name);
  if (!d) return "";
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" focusable="false" aria-hidden="true"><path d="${d}"/></svg>`;
}
