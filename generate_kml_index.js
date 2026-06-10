#!/usr/bin/env node
/**
 * Script pour générer un index des fichiers KML
 * Usage: node generate_kml_index.js
 */

const fs = require('fs');
const path = require('path');

const kmlDir = path.join(__dirname, 'kml');
const outputFile = path.join(__dirname, 'kml_index.json');

const kmlIndex = [];

try {
    // Lire tous les dossiers dans kml/
    const rids = fs.readdirSync(kmlDir, { withFileTypes: true })
        .filter(dirent => dirent.isDirectory())
        .map(dirent => dirent.name);

    // Pour chaque rid, chercher les fichiers KML
    rids.forEach(rid => {
        const ridDir = path.join(kmlDir, rid);
        try {
            const files = fs.readdirSync(ridDir).filter(f => f.toLowerCase().endsWith('.kml'));
            if (files.length > 0) {
                kmlIndex.push({
                    rid: parseInt(rid, 10),
                    kml_files: files.map(f => `kml/${rid}/${f}`)
                });
            }
        } catch (e) {
            console.warn(`Erreur en lisant le dossier ${rid}:`, e.message);
        }
    });

    // Écrire le fichier index
    fs.writeFileSync(outputFile, JSON.stringify(kmlIndex, null, 2));
    console.log(`✅ Index KML généré: ${outputFile}`);
    console.log(`   ${kmlIndex.length} randonnées avec fichiers KML trouvées`);

} catch (error) {
    console.error('Erreur lors de la génération de l\'index KML:', error);
    process.exit(1);
}
