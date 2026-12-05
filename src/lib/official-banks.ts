// Nicaragua. Fixed public links endorsed by the banks, never user-supplied URLs.
export const officialBanks: ReadonlyArray<{ name: string; href: string; instruction?: string }> = [
  {
    name: "BAC",
    href: "https://www.baccredomatic.com/es-ni/personas/bienvenida-banca-en-linea",
    instruction:
      "Tocá Ingresar en BAC. Para autocompletar el usuario y la contraseña la próxima vez, guardalos en el gestor de contraseñas de tu dispositivo cuando iniciés sesión en BAC.",
  },
  {
    name: "LAFISE",
    href: "https://www.lafise.com/blb/banca-personal/canales-alternos/lafise-bancanet-web/index.html",
    instruction: "En el sitio oficial, tocá Bancanet.",
  },
  {
    name: "Banpro",
    href: "https://www.banprogrupopromerica.com.ni/registro/",
    instruction: "Elegí Banca Digital o la banca anterior.",
  },
];
