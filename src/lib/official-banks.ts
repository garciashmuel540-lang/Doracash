// Nicaragua. Fixed public links endorsed by the banks, never user-supplied URLs.
export const officialBanks: ReadonlyArray<{ name: string; href: string; instruction?: string }> = [
  {
    name: "BAC",
    href: "https://www.sucursalelectronica.com/",
  },
  {
    name: "LAFISE",
    href: "https://www.lafise.com/blb/banca-personal/canales-alternos/lafise-bancanet-web/index.html",
    instruction: "En el sitio oficial, tocá Bancanet.",
  },
  {
    name: "Banpro",
    href: "https://bancadigitalv2.banprogrupopromerica.com.ni/apps/OnlineBanking/#/AuthenticationMA/frmLogin",
  },
];
