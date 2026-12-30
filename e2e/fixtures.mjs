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
  // Doors whose Event the site cannot read (core fails, or answers late), and another Event's.
  doors: {
    dayFails: "4a1c9d2f-0b5e-4f7a-9c8b-2d3e4f5a6b7c",
    daySlow: "5b2d0e3a-1c6f-4a8b-8d9c-3e4f5a6b7c8d",
    otherEvent: "6c3e1f4b-2d7a-4b9c-9e0d-4f5a6b7c8d9e",
  },
  eventDay: "5d0c7a52-6b1e-4f3a-9c2d-7e8f9a0b1c2d",
  event: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  // The one address the stand-in's door knows; any other has no registration.
  guestEmail: "deniz@example.com",
  // The attendance display's key.
  display: "FFFFFFFFFFFFFFFFFFFFFFFFFF",
  doorToken: "v1.e2e.door-token-not-real",
  // Competitions by what core shows of them; `changing` is set by a test, core cannot read `down`.
  competition: {
    live: "ornek-canli-1a2b3c",
    empty: "ornek-bos-1a2b3c",
    frozen: "ornek-donmus-1a2b3c",
    ended: "ornek-bitti-1a2b3c",
    published: "ornek-ilan-1a2b3c",
    changing: "ornek-degisen-1a2b3c",
    down: "ornek-okunamaz-1a2b3c",
    unknown: "ornek-yok-1a2b3c",
  },
  series: { slug: "ornek-seri", empty: "ornek-bos-seri", season: "7a0c6a52-5d0c-4c39-9d0a-0b6f5f0f7d11", down: "ornek-okunamaz-seri" },
};
