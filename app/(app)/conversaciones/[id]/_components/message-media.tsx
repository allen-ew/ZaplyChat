"use client";

import { useEffect, useState } from "react";

export function MessageMedia({ path }: { path: string }) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/media/${path}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        if (active) setSignedUrl(data.signedUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [path]);

  if (failed) {
    return <span className="text-xs opacity-70">No se pudo cargar la imagen.</span>;
  }
  if (!signedUrl) {
    return <span className="text-xs opacity-70">Cargando imagen…</span>;
  }
  return (
    <a href={signedUrl} target="_blank" rel="noopener noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={signedUrl}
        alt="Imagen del cliente"
        className="max-w-[320px] cursor-pointer rounded-lg"
      />
    </a>
  );
}
