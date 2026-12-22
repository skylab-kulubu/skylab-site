// The made-up keys the stand-in core (e2e/stand-in-core.mjs) knows and the tests open.
export const fixtures = {
  ticket: {
    atDoor: "AAAAAAAAAAAAAAAAAAAAAAAAAA",
    later: "BBBBBBBBBBBBBBBBBBBBBBBBBB",
    cancelled: "CCCCCCCCCCCCCCCCCCCCCCCCCC",
    coOrganized: "EEEEEEEEEEEEEEEEEEEEEEEEEE",
    unknown: "DDDDDDDDDDDDDDDDDDDDDDDDDD",
  },
  certificate: {
    valid: "5E1A9102C0FFEE7B3D44A1F09C2E6B71",
    revoked: "0123456789ABCDEF0123456789ABCDEF",
    coOrganized: "C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0C0",
    unknown: "FEDCBA9876543210FEDCBA9876543210",
  },
  // coOrganizerNames as core sends it: codes with their Turkish names, one string.
  coOrganizerNames:
    "WEBLAB · Web Geliştirme, SKY-SEC · Siber Güvenlik, GAMELAB · Oyun Geliştirme, MOBILELAB · Mobil Uygulama Geliştirme",
  session: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b",
  doorToken: "v1.e2e.door-token-not-real",
};
