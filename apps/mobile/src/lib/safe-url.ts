/** N'ouvre que du http(s) : les URL de règlement et de fiche INPN viennent d'un
    amont tiers (le WFS PatriNat), elles ne doivent jamais déclencher un autre
    scheme via Linking. Partagé par la fiche sentier et la feuille de zone. */
export function safeHttpUrl(raw: string | undefined): string | null {
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  return raw;
}
