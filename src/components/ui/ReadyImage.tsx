"use client";

import { useState } from "react";
import Image, { type ImageProps } from "next/image";
import { copyFor, readyCopies } from "@/lib/ready-copies";

/**
 * next/image, with the picture's ready copies (src/lib/ready-copies.ts) in its srcset. A
 * picture without any, or whose copy does not load, goes through the optimizer.
 */
export function ReadyImage({ src, alt, ...props }: Omit<ImageProps, "src"> & { src: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const copies = failed === src ? null : readyCopies(src);

  if (!copies) return <Image src={src} alt={alt} {...props} />;
  if (copies.length === 1) {
    return <Image src={copies[0].url} alt={alt} unoptimized onError={() => setFailed(src)} {...props} />;
  }
  return (
    <Image
      src={src}
      alt={alt}
      loader={({ width }) => copyFor(copies, width)}
      onError={() => setFailed(src)}
      {...props}
    />
  );
}
