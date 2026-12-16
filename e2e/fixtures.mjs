// The made-up keys the stand-in core (e2e/stand-in-core.mjs) knows and the tests open.
export const fixtures = {
  ticket: {
    atDoor: "AAAAAAAAAAAAAAAAAAAAAAAAAA",
    later: "BBBBBBBBBBBBBBBBBBBBBBBBBB",
    cancelled: "CCCCCCCCCCCCCCCCCCCCCCCCCC",
    unknown: "DDDDDDDDDDDDDDDDDDDDDDDDDD",
  },
  certificate: {
    valid: "5E1A9102C0FFEE7B3D44A1F09C2E6B71",
    revoked: "0123456789ABCDEF0123456789ABCDEF",
    unknown: "FEDCBA9876543210FEDCBA9876543210",
  },
  session: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b",
  doorToken: "v1.e2e.door-token-not-real",
};
