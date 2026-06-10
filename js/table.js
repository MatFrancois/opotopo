/**
 * Gestion de la table DataTables
 */

class TableManager {
    constructor() {
        this.table = null;
        this.data = [];
    }

    /**
     * Échappe les caractères HTML pour prévenir les injections XSS
     */
    escapeHtml(str) {
        if (str == null) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    /**
     * Charge les données depuis le fichier JSON
     */
    async loadData() {
        try {
            const response = await fetch(CONFIG.dataPath);
            if (!response.ok) {
                throw new Error(`Erreur HTTP: ${response.status}`);
            }
            this.data = await response.json();
            return this.data;
        } catch (error) {
            console.error('Erreur lors du chargement des données:', error);
            throw error;
        }
    }

    /**
     * Remplit le tableau HTML avec les données
     */
    populateTable() {
        const tbody = document.querySelector('#randonnees-table tbody');
        tbody.innerHTML = ''; // Vide le tableau
        const e = (v) => this.escapeHtml(v);

        this.data.forEach((rando) => {
            const row = document.createElement('tr');
            if (rando.rid !== undefined) {
                row.dataset.rid = rando.rid;
            }
            // Store key info in data attributes for minimap popup
            row.dataset.randonnee = rando.randonnee || '';
            row.dataset.kms = rando.kms || '';
            row.dataset.deniv = rando.deniv || '';
            row.dataset.type = rando.type || '';
            const isHivernal = rando.type === 'Hivernal';
            const randonneeLabel = isHivernal
                ? `<span class="hivernal-label">❄️ ${e(rando.randonnee)}</span>`
                : e(rando.randonnee);
            row.innerHTML = `
                <td>${e(rando.alt)}</td>
                <td>${e(rando.niveaux)}</td>
                <td>${randonneeLabel}</td>
                <td>${e(rando.temps_minute)}</td>
                <td>${e(rando.deniv)}</td>
                <td>${e(rando.kms)}</td>
                <td>${e(rando.regions)}</td>
                <td>${e(rando.vallees)}</td>
                <td>${e(rando.piolet)}</td>
                <td>${e(rando.crampons)}</td>
                <td>${e(rando.n_com)}</td>
                <td>${rando.note != null ? rando.note.toFixed(1) + ' ± ' + (rando.note_sd != null ? rando.note_sd.toFixed(1) : '?') : ''}</td>
                <td><a href="${e(rando.url)}" target="_blank" rel="noopener noreferrer">Lien</a></td>
            `;
            tbody.appendChild(row);
        });
    }

    /**
     * Initialise DataTables avec la configuration
     */
    initializeDataTable() {
        this.table = $('#randonnees-table').DataTable(CONFIG.dataTableConfig);
        return this.table;
    }

    /**
     * Extrait les régions uniques des données
     */
    getUniqueRegions() {
        return [...new Set(this.data.map(r => r.regions))].sort();
    }

    /**
     * Extrait les niveaux uniques des données
     */
    getUniqueNiveaux() {
        return [...new Set(this.data.map(r => r.niveaux))].sort();
    }

    /**
     * Extrait les vallées uniques des données
     */
    getUniqueVallees() {
        return [...new Set(this.data.map(r => r.vallees).filter(Boolean))].sort();
    }

    /**
     * Obtient l'instance de la table DataTables
     */
    getTable() {
        return this.table;
    }

    /**
     * Obtient les données chargées
     */
    getData() {
        return this.data;
    }
}
