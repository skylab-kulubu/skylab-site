// A Board (Yönetim / Denetim) card shows what the editor entered in the CMS: the name, the
// duty, the photo and the links, as they are. No other list decides what a card shows.
// A link that is not an http(s) address is left out.

import { webUrl } from "./web-url.ts";

export type BoardLinkLabel = "LinkedIn" | "GitHub" | "Twitter" | "Instagram";

export type BoardMember = {
  name?: string;
  image?: string | { src?: string } | null;
  linkedin?: string;
  github?: string;
  twitter?: string;
  instagram?: string;
};

/** The photo's address, empty when the card has none. */
export function boardImageSrc(image: BoardMember["image"]): string {
  if (!image) return "";
  return typeof image === "string" ? image : image.src || "";
}

/** The links the card has, in a fixed order; an empty field or one that is not http(s) is left out. */
export function boardLinks(member: BoardMember): Array<{ label: BoardLinkLabel; url: string }> {
  const links: Array<{ label: BoardLinkLabel; url: string }> = [
    { label: "LinkedIn", url: webUrl(member.linkedin) },
    { label: "GitHub", url: webUrl(member.github) },
    { label: "Twitter", url: webUrl(member.twitter) },
    { label: "Instagram", url: webUrl(member.instagram) },
  ];
  return links.filter((link) => link.url !== "");
}
