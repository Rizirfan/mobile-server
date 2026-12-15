// Enterprise suite theme (Microsoft Fluent / Outlook + AWS console + Zoho):
// one corporate blue across Drive, Music and Admin — like a single
// productivity suite — over a dark navy top bar (AWS/Zoho style),
// white navigation pane, and light-gray Fluent canvas (#F5F5F5).
const enterprise = {
  ink: "#242424",
  inkMuted: "#616161",
  accent: "#0F6CBD",
  accentHover: "#115EA3",
  accentSoft: "rgba(15, 108, 189, 0.12)",
  accentSolid: "#0F6CBD",
  pageBg: "#F5F5F5",
  sidebarBg: "#FFFFFF",
  headerBg: "#232F3E",
  cardBg: "#FFFFFF",
  searchBg: "#FFFFFF",
  avatarBg: "#0F6CBD",
  borderSubtle: "#E0E0E0",
};

export const APP_THEMES = {
  cloud: { id: "cloud", ...enterprise },
  music: { id: "music", ...enterprise },
  admin: { id: "admin", ...enterprise },
};
