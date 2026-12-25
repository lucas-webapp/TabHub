// LIRE UN ZIP, juste ce qu'il faut : les `.gp` (Guitar Pro 7 et 8) et les `.mxl` (MusicXML compressé) en sont. Le navigateur sait
// décompresser ; il ne reste qu'à lire le sommaire, à la fin du fichier.

/** `{ noms, lire(nom) → Promise<Uint8Array> }`. Lève si ce n'est pas un zip lisible. */
export function lireZip(octets) {
    const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
    let fin = octets.length - 22;
    while (fin >= 0 && vue.getUint32(fin, true) !== 0x06054b50) fin--;
    if (fin < 0) throw new Error('zip sans sommaire');
    const fiches = new Map();
    for (let p = vue.getUint32(fin + 16, true), i = vue.getUint16(fin + 10, true); i > 0; i--) {
        if (vue.getUint32(p, true) !== 0x02014b50) throw new Error('sommaire de zip abîmé');
        const [nom, extra, note] = [28, 30, 32].map((d) => vue.getUint16(p + d, true));
        fiches.set(new TextDecoder().decode(octets.subarray(p + 46, p + 46 + nom)), { methode: vue.getUint16(p + 10, true), taille: vue.getUint32(p + 20, true), place: vue.getUint32(p + 42, true) });
        p += 46 + nom + extra + note;
    }
    return {
        noms: [...fiches.keys()],
        async lire(nom) {
            const { methode, taille, place } = fiches.get(nom);
            // Les longueurs du nom et des extras se relisent ICI : elles diffèrent parfois de celles du sommaire.
            const debut = place + 30 + vue.getUint16(place + 26, true) + vue.getUint16(place + 28, true);
            const donnees = octets.subarray(debut, debut + taille);
            if (methode === 0) return donnees;
            if (methode !== 8) throw new Error('compression inconnue');
            const flux = new Blob([donnees]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
            return new Uint8Array(await new Response(flux).arrayBuffer());
        },
    };
}
