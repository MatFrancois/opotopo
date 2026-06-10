/**
 * Gestion des filtres de l'application
 */

// Libellés associés aux emojis de niveau de difficulté
const NIVEAU_LABELS = {
    '👡': 'marcheur',
    '👟': 'randonneur',
    '🥾': 'montagnard',
    '🧗': 'grimpeur'
};

// Ordre d'affichage des niveaux, du plus facile au plus difficile
const NIVEAU_ORDER = ['👡', '👟', '🥾', '🧗'];

class FilterManager {
    constructor(table) {
        this.table = table;
        this.selectedRegions = [];
        this.selectedNiveaux = [];
        this.autocompleteTimeout = null;
        this.selectedCity = null;
        this.startPositions = [];
        this.startPositionsMap = new Map();
        this.startPositionsLoaded = false;
        this.distanceFilterActive = false;
        this.advancedFilterFunction = null;
        this.pendingDistanceUpdate = false;
        this.distanceInput = $('#distance-max');
    }

    /**
     * Initialise tous les filtres
     */
    async initializeFilters() {
        this.attachGlobalSearchListener();
        this.attachAdvancedFilterListeners();
        this.attachClearButtonListener();
        this.initializeCityAutocomplete();
        this.distanceInput.prop('disabled', true);
        await this.loadStartPositions();
        this.distanceInput.prop('disabled', false);
        this.attachDistanceFilterListener();
        if (this.pendingDistanceUpdate) {
            this.applyDistanceFilter();
            this.pendingDistanceUpdate = false;
        }
    }

    /**
     * Attache l'écouteur pour la recherche globale (remplace la barre de recherche native de DataTables)
     */
    attachGlobalSearchListener() {
        $('#global-search').on('input', () => {
            this.table.search($('#global-search').val()).draw();
        });
    }

    /**
     * Attache les écouteurs d'événements pour les filtres avancés
     */
    attachAdvancedFilterListeners() {
        $('#advanced-filters input, #advanced-filters select').on('input change', () => {
            this.applyAdvancedFilters();
        });
    }

    /**
     * Attache l'écouteur pour le bouton de réinitialisation
     */
    attachClearButtonListener() {
        $('#clear-all-filters').click(() => {
            this.clearAllFilters();
        });
    }

    /**
     * Charge les positions de départ des randonnées
     */
    async loadStartPositions() {
        try {
            const response = await fetch('kml_start_positions.json');
            if (!response.ok) {
                throw new Error(`Erreur HTTP: ${response.status}`);
            }
            this.startPositions = await response.json();
            
            this.startPositionsMap = new Map(
                this.startPositions.map(pos => [String(pos.rid), pos])
            );
            
            console.log(`${this.startPositions.length} positions de départ chargées`);
        } catch (error) {
            console.error('Erreur lors du chargement des positions de départ:', error);
            this.startPositions = [];
            this.startPositionsMap = new Map();
            this.distanceInput.prop('disabled', true);
            $('#distance-info').text('Impossible de charger les positions de départ; filtre de distance désactivé.');
        } finally {
            this.startPositionsLoaded = true;
        }
    }

    /**
     * Attache l'écouteur pour le filtre de distance
     */
    attachDistanceFilterListener() {
        $('#distance-max').on('input change', () => {
            this.applyDistanceFilter();
        });
    }

    /**
     * Calcule la distance entre deux points GPS (formule de Haversine)
     * @param {number} lat1 - Latitude du point 1
     * @param {number} lon1 - Longitude du point 1
     * @param {number} lat2 - Latitude du point 2
     * @param {number} lon2 - Longitude du point 2
     * @returns {number} Distance en kilomètres
     */
    calculateDistance(lat1, lon1, lat2, lon2) {
        // Validation des coordonnées
        if (!this.isValidCoordinate(lat1, lon1) || !this.isValidCoordinate(lat2, lon2)) {
            console.warn('Coordonnées GPS invalides:', { lat1, lon1, lat2, lon2 });
            return Infinity; // Distance infinie pour coordonnées invalides
        }
        
        const R = 6371; // Rayon de la Terre en km
        const dLat = this.toRadians(lat2 - lat1);
        const dLon = this.toRadians(lon2 - lon1);
        
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                  Math.cos(this.toRadians(lat1)) * Math.cos(this.toRadians(lat2)) *
                  Math.sin(dLon / 2) * Math.sin(dLon / 2);
        
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distance = R * c;
        
        return distance;
    }

    /**
     * Valide les coordonnées GPS
     * @param {number} lat - Latitude
     * @param {number} lon - Longitude
     * @returns {boolean} True si valide
     */
    isValidCoordinate(lat, lon) {
        return typeof lat === 'number' && typeof lon === 'number' &&
               !isNaN(lat) && !isNaN(lon) &&
               lat >= -90 && lat <= 90 &&
               lon >= -180 && lon <= 180;
    }

    /**
     * Convertit des degrés en radians
     */
    toRadians(degrees) {
        return degrees * (Math.PI / 180);
    }

    /**
     * Parse une valeur de filtre numérique, retourne le fallback si vide ou invalide.
     * Corrige le problème de parseFloat(val) || default qui échoue pour la valeur 0.
     * @param {string} val - Valeur du champ
     * @param {number} fallback - Valeur par défaut si vide
     * @returns {number}
     */
    parseFilterValue(val, fallback) {
        if (val === '' || val === undefined || val === null) return fallback;
        const n = parseFloat(val);
        return isNaN(n) ? fallback : n;
    }

    escapeRegex(value) {
        if (typeof value !== 'string') return '';
        return value.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    }

    /**
     * Échappe les caractères HTML pour l'affichage dans les chips de filtres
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
     * Applique le filtre de distance
     */
    applyDistanceFilter() {
        // Nettoie d'abord tout ancien filtre de distance
        this.removeDistanceFilter();
        
        if (!this.selectedCity) {
            console.log('[DEBUG] Aucune ville sélectionnée');
            $('#distance-info').text('');
            if (this.table) {
                this.table.draw();
            }
            return;
        }

        const maxDistance = this.parseFilterValue($('#distance-max').val(), 0);
        if (maxDistance <= 0) {
            console.log(`[DEBUG] Distance invalide: ${maxDistance}`);
            $('#distance-info').text('');
            if (this.table) {
                this.table.draw();
            }
            return;
        }

        console.log(`Filtrage des randonnées à moins de ${maxDistance} km de ${this.selectedCity.name}`);

        // Marque que le filtre de distance est actif
        this.distanceFilterActive = true;
        this.currentMaxDistance = maxDistance;

        // Crée un filtre personnalisé basé sur la distance
        this.distanceFilterFunction = (settings, data, dataIndex) => {
            // Récupère le rid depuis la ligne du tableau
            const row = this.table.row(dataIndex).node();
            const rid = $(row).data('rid');

            if (rid === undefined) {
                return false; // Exclut les lignes sans rid lors du filtrage par distance
            }

            // Trouve la position de départ via le Map (O(1) au lieu de O(n))
            const startPos = this.startPositionsMap.get(String(rid));
            
            if (!startPos || !startPos.start_position) {
                return false; // Exclut les lignes sans position lors du filtrage par distance
            }

            // Calcule la distance
            const distance = this.calculateDistance(
                this.selectedCity.lat,
                this.selectedCity.lon,
                startPos.start_position.latitude,
                startPos.start_position.longitude
            );

            // Garde uniquement les randonnées dans le rayon
            return distance <= this.currentMaxDistance;
        };

        // Ajoute le filtre
        $.fn.dataTable.ext.search.push(this.distanceFilterFunction);

        // Redessine la table (n'appelle PAS applyAdvancedFilters ici !)
        if (this.table) {
            this.table.draw();
            // Affiche le message d'information après le rendu
            const displayedCount = this.table.rows({ search: 'applied' }).count();
            $('#distance-info').html(
                `<i class="fas fa-map-marker-alt me-1"></i>` +
                `${displayedCount} randonnée(s) à moins de ${maxDistance} km de ${this.selectedCity.name}`
            );
        }
    }

    /**
     * Retire le filtre de distance actif
     */
    removeDistanceFilter() {
        if (this.distanceFilterActive && this.distanceFilterFunction) {
            const index = $.fn.dataTable.ext.search.indexOf(this.distanceFilterFunction);
            if (index > -1) {
                $.fn.dataTable.ext.search.splice(index, 1);
            }
            this.distanceFilterActive = false;
            this.distanceFilterFunction = null;
            this.currentMaxDistance = null;
        }
    }

    /**
     * Applique tous les filtres avancés
     */
    applyAdvancedFilters() {
        // Retire l'ancien filtre avancé s'il existe
        this.removeAdvancedFilter();

        const altMin = this.parseFilterValue($('#alt-min').val(), -Infinity);
        const altMax = this.parseFilterValue($('#alt-max').val(), Infinity);
        const tempsMax = this.parseFilterValue($('#temps-max').val(), Infinity);
        const denivMin = this.parseFilterValue($('#deniv-min').val(), -Infinity);
        const denivMax = this.parseFilterValue($('#deniv-max').val(), Infinity);
        const distMin = this.parseFilterValue($('#dist-min').val(), -Infinity);
        const distMax = this.parseFilterValue($('#dist-max').val(), Infinity);
        const pioletChecked = $('#piolet-check').is(':checked');
        const cramponsChecked = $('#crampons-check').is(':checked');
        const hivernalChecked = $('#hivernal-check').is(':checked');
        const noteFilter = $('#note-filter').val();

        // Applique les filtres de colonne (vallées)
        const applyColumnFilters = () => {
            const vallees = $('#vallees-select').val() || [];
            const valleesSearch = vallees.length
                ? '^(' + vallees.map(v => this.escapeRegex(v)).join('|') + ')$'
                : '';
            this.table.column(7).search(valleesSearch, true, false);
        };

        // Vérifie si au moins un filtre avancé est actif
        const hasActiveFilter =
            $('#alt-min').val() !== '' ||
            $('#alt-max').val() !== '' ||
            $('#temps-max').val() !== '' ||
            $('#deniv-min').val() !== '' ||
            $('#deniv-max').val() !== '' ||
            $('#dist-min').val() !== '' ||
            $('#dist-max').val() !== '' ||
            pioletChecked ||
            cramponsChecked ||
            hivernalChecked ||
            noteFilter !== '';

        // Si aucun filtre n'est actif, applique juste les filtres de colonne et redessine
        if (!hasActiveFilter) {
            if (this.table) {
                applyColumnFilters();
                // Rafraîchit la table
                this.table.draw();
            }
            return;
        }

        // Crée un nouveau filtre personnalisé
        this.advancedFilterFunction = (settings, data, dataIndex) => {
            const alt = parseFloat(data[0]) || 0;
            if (alt < altMin || alt > altMax) return false;

            const temps = parseFloat(data[3]) || 0;
            if (temps > tempsMax) return false;

            const deniv = parseFloat(data[4]) || 0;
            if (deniv < denivMin || deniv > denivMax) return false;

            const dist = parseFloat(data[5]) || 0;
            if (dist < distMin || dist > distMax) return false;

            // Vérifie si piolet est requis (doit être égal à 1 ou "1")
            if (pioletChecked && data[8] != 1) return false;

            // Vérifie si crampons sont requis (doit être égal à 1 ou "1")
            if (cramponsChecked && data[9] != 1) return false;

            // Filtre les randonnées hivernales uniquement
            if (hivernalChecked) {
                const row = this.table.row(dataIndex).node();
                if ($(row).data('type') !== 'Hivernal') return false;
            }

            // Filtre selon la présence ou non d'une note
            const hasNote = String(data[11] || '').trim() !== '';
            if (noteFilter === 'avec' && !hasNote) return false;
            if (noteFilter === 'sans' && hasNote) return false;

            return true;
        };

        // Ajoute le filtre
        $.fn.dataTable.ext.search.push(this.advancedFilterFunction);

        applyColumnFilters();

        // Rafraîchit la table
        this.table.draw();
    }

    /**
     * Retire le filtre avancé actif
     */
    removeAdvancedFilter() {
        if (this.advancedFilterFunction) {
            const index = $.fn.dataTable.ext.search.indexOf(this.advancedFilterFunction);
            if (index > -1) {
                $.fn.dataTable.ext.search.splice(index, 1);
            }
            this.advancedFilterFunction = null;
        }
    }

    /**
     * Initialise l'autocomplétion pour le champ ville
     */
    initializeCityAutocomplete() {
        const input = $('#depart-ville');
        const suggestionsDiv = $('#ville-autocomplete');
        let activeIndex = -1;

        // Gestionnaire de saisie avec debounce
        input.on('input', (e) => {
            const query = e.target.value.trim();
            
            // Efface le timeout précédent
            if (this.autocompleteTimeout) {
                clearTimeout(this.autocompleteTimeout);
            }

            if (query.length < 2) {
                suggestionsDiv.removeClass('show').empty();
                return;
            }

            // Attend 300ms après la dernière frappe avant de chercher
            this.autocompleteTimeout = setTimeout(() => {
                this.searchCities(query, suggestionsDiv);
            }, 300);
        });

        // Gestionnaire de navigation au clavier
        input.on('keydown', (e) => {
            const suggestions = suggestionsDiv.find('.autocomplete-suggestion');
            
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                activeIndex = Math.min(activeIndex + 1, suggestions.length - 1);
                this.updateActiveSuggestion(suggestions, activeIndex);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                activeIndex = Math.max(activeIndex - 1, -1);
                this.updateActiveSuggestion(suggestions, activeIndex);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                if (activeIndex >= 0 && suggestions.length > 0) {
                    $(suggestions[activeIndex]).trigger('click');
                }
            } else if (e.key === 'Escape') {
                suggestionsDiv.removeClass('show').empty();
                activeIndex = -1;
            }
        });

        // Ferme les suggestions si on clique ailleurs
        $(document).on('click', (e) => {
            if (!$(e.target).closest('#depart-ville, #ville-autocomplete').length) {
                suggestionsDiv.removeClass('show').empty();
                activeIndex = -1;
            }
        });
    }

    /**
     * Recherche des villes via l'API Nominatim
     */
    async searchCities(query, suggestionsDiv) {
        try {
            // Affiche un indicateur de chargement
            suggestionsDiv.html('<div class="autocomplete-suggestion">Recherche en cours...</div>').addClass('show');
            
            // Utilise l'API Nominatim d'OpenStreetMap
            const response = await fetch(
                `https://nominatim.openstreetmap.org/search?` +
                `q=${encodeURIComponent(query)}&` +
                `format=json&` +
                `addressdetails=1&` +
                `limit=8&` +
                `accept-language=fr,es,ca,en`,
                {
                    headers: {
                        'Accept': 'application/json',
                        'Accept-Language': 'fr,es,ca,en'
                    }
                }
            );

            if (!response.ok) {
                throw new Error(`Erreur HTTP: ${response.status}`);
            }

            const data = await response.json();
            this.displaySuggestions(data, suggestionsDiv);
        } catch (error) {
            console.error('Erreur autocomplétion:', error);
            suggestionsDiv.html(
                '<div class="autocomplete-suggestion text-danger">' +
                '<small>Erreur de connexion. Veuillez réessayer.</small>' +
                '</div>'
            ).addClass('show');
            
            // Cache le message d'erreur après 3 secondes
            setTimeout(() => {
                suggestionsDiv.removeClass('show').empty();
            }, 3000);
        }
    }

    /**
     * Affiche les suggestions de villes
     */
    displaySuggestions(cities, suggestionsDiv) {
        suggestionsDiv.empty();

        if (cities.length === 0) {
            suggestionsDiv.removeClass('show');
            return;
        }

        cities.forEach((city) => {
            const name = city.name || city.display_name.split(',')[0];
            const details = this.getCityDetails(city);
            
            const suggestion = $(`
                <div class="autocomplete-suggestion" data-lat="${city.lat}" data-lon="${city.lon}">
                    <div class="autocomplete-suggestion-name">${name}</div>
                    <div class="autocomplete-suggestion-details">${details}</div>
                </div>
            `);

            suggestion.on('click', () => {
                this.selectCity(name, city.lat, city.lon);
                suggestionsDiv.removeClass('show').empty();
            });

            suggestionsDiv.append(suggestion);
        });

        suggestionsDiv.addClass('show');
    }

    /**
     * Extrait les détails d'une ville
     */
    getCityDetails(city) {
        const parts = [];
        
        if (city.address) {
            if (city.address.county && city.address.county !== city.name) {
                parts.push(city.address.county);
            }
            if (city.address.state) {
                parts.push(city.address.state);
            }
        }
        
        return parts.length > 0 ? parts.join(', ') : city.display_name;
    }

    /**
     * Met à jour la suggestion active
     */
    updateActiveSuggestion(suggestions, activeIndex) {
        suggestions.removeClass('active');
        if (activeIndex >= 0 && activeIndex < suggestions.length) {
            $(suggestions[activeIndex]).addClass('active');
        }
    }

    /**
     * Sélectionne une ville
     */
    selectCity(name, lat, lon) {
        $('#depart-ville').val(name);
        
        const numLat = parseFloat(lat);
        const numLon = parseFloat(lon);
        
        this.selectedCity = { name, lat: numLat, lon: numLon };
        console.log('Ville sélectionnée:', this.selectedCity);
        
        const maxDistance = this.parseFilterValue($('#distance-max').val(), 0);
        if (maxDistance > 0) {
            if (this.startPositionsLoaded) {
                this.applyDistanceFilter();
            } else {
                this.pendingDistanceUpdate = true;
            }
        }
    }

    /**
     * Crée les boutons de filtre par région
     */
    createRegionButtons(regions) {
        const regionFilters = $('#region-filters');

        const allButton = $('<button type="button" class="btn btn-primary btn-sm me-1 mb-1">Tous</button>');
        allButton.click(() => {
            this.selectedRegions = [];
            $('.region-btn').removeClass('active');
            if (this.table) {
                this.table.column(6).search('').draw();
            }
        });
        regionFilters.append(allButton);

        regions.forEach((region) => {
            const button = $('<button type="button" class="btn btn-outline-primary btn-sm me-1 mb-1 region-btn"></button>').text(region);
            button.click(() => {
                this.toggleRegion(region, button);
            });
            regionFilters.append(button);
        });
    }

    /**
     * Active/désactive une région
     */
    toggleRegion(region, button) {
        const index = this.selectedRegions.indexOf(region);
        if (index > -1) {
            this.selectedRegions.splice(index, 1);
            button.removeClass('active');
        } else {
            this.selectedRegions.push(region);
            button.addClass('active');
        }
        
        const searchTerm = this.selectedRegions.length ? this.selectedRegions.map(r => this.escapeRegex(r)).join('|') : '';
        if (this.table) {
            this.table.column(6).search(searchTerm, true, false).draw();
        }
    }

    /**
     * Crée les boutons de filtre par niveau (emojis cliquables)
     */
    createNiveauButtons(niveaux) {
        const niveauFilters = $('#niveau-filters');
        const present = new Set(niveaux);

        NIVEAU_ORDER.filter((niveau) => present.has(niveau)).forEach((niveau) => {
            const label = NIVEAU_LABELS[niveau] || niveau;
            const button = $('<button type="button" class="btn btn-outline-secondary btn-sm me-1 mb-1 niveau-btn"></button>')
                .attr('data-niveau', niveau)
                .text(`${niveau} ${label}`);
            button.click(() => {
                this.toggleNiveau(niveau, button);
            });
            niveauFilters.append(button);
        });
    }

    /**
     * Active/désactive un niveau
     */
    toggleNiveau(niveau, button) {
        const index = this.selectedNiveaux.indexOf(niveau);
        if (index > -1) {
            this.selectedNiveaux.splice(index, 1);
            button.removeClass('active');
        } else {
            this.selectedNiveaux.push(niveau);
            button.addClass('active');
        }

        const searchTerm = this.selectedNiveaux.length
            ? this.selectedNiveaux.map(n => this.escapeRegex(n)).join('|')
            : '';
        if (this.table) {
            this.table.column(1).search(searchTerm, true, false).draw();
        }
    }

    /**
     * Remplit le sélecteur multiple de vallées
     */
    populateValleesSelector(vallees) {
        const select = $('#vallees-select');
        select.empty();

        vallees.forEach((vallee) => {
            select.append(`<option value="${this.escapeHtml(vallee)}">${this.escapeHtml(vallee)}</option>`);
        });
    }

    /**
     * Met à jour le compteur de résultats et les chips de filtres actifs.
     * Appelé à chaque redessin de la table (DataTables `draw.dt`).
     */
    updateResultsBar() {
        if (!this.table) return;

        const total = this.table.rows().count();
        const filtered = this.table.rows({ search: 'applied' }).count();
        const label = total > 1 ? 'randonnées' : 'randonnée';
        const text = filtered === total
            ? `${total} ${label}`
            : `${filtered} / ${total} ${label}`;
        $('#results-count').html(`<i class="fas fa-list me-1"></i>${text}`);

        this.renderActiveFilterChips();
    }

    /**
     * Construit les chips représentant les filtres actuellement actifs,
     * chacune avec un bouton permettant de retirer ce filtre individuellement.
     */
    renderActiveFilterChips() {
        const container = $('#active-filters-chips');
        container.empty();

        const chips = [];

        const globalSearch = $('#global-search').val();
        if (globalSearch) {
            chips.push({
                label: `Recherche : "${globalSearch}"`,
                onRemove: () => {
                    $('#global-search').val('');
                    this.table.search('').draw();
                }
            });
        }

        this.selectedRegions.forEach((region) => {
            chips.push({
                label: `Région : ${region}`,
                onRemove: () => {
                    const button = $('.region-btn').filter((_, el) => $(el).text() === region);
                    this.toggleRegion(region, button);
                }
            });
        });

        if (this.selectedCity && this.distanceFilterActive) {
            chips.push({
                label: `À moins de ${this.currentMaxDistance} km de ${this.selectedCity.name}`,
                onRemove: () => {
                    $('#depart-ville').val('');
                    $('#distance-max').val('');
                    this.selectedCity = null;
                    this.removeDistanceFilter();
                    $('#distance-info').text('');
                    if (this.table) this.table.draw();
                }
            });
        }

        this.selectedNiveaux.forEach((niveau) => {
            chips.push({
                label: `${niveau} ${NIVEAU_LABELS[niveau] || ''}`.trim(),
                onRemove: () => {
                    const button = $('.niveau-btn').filter((_, el) => $(el).data('niveau') === niveau);
                    this.toggleNiveau(niveau, button);
                }
            });
        });

        const vallees = $('#vallees-select').val() || [];
        vallees.forEach((vallee) => {
            chips.push({
                label: `Vallée : ${vallee}`,
                onRemove: () => {
                    $('#vallees-select option').filter((_, opt) => opt.value === vallee).prop('selected', false);
                    this.applyAdvancedFilters();
                }
            });
        });

        const altMin = $('#alt-min').val();
        const altMax = $('#alt-max').val();
        if (altMin || altMax) {
            chips.push({
                label: `Altitude : ${altMin || '0'} – ${altMax || '∞'} m`,
                onRemove: () => {
                    $('#alt-min, #alt-max').val('');
                    this.applyAdvancedFilters();
                }
            });
        }

        const denivMin = $('#deniv-min').val();
        const denivMax = $('#deniv-max').val();
        if (denivMin || denivMax) {
            chips.push({
                label: `Dénivelé : ${denivMin || '0'} – ${denivMax || '∞'} m`,
                onRemove: () => {
                    $('#deniv-min, #deniv-max').val('');
                    this.applyAdvancedFilters();
                }
            });
        }

        const distMin = $('#dist-min').val();
        const distMax = $('#dist-max').val();
        if (distMin || distMax) {
            chips.push({
                label: `Distance parcours : ${distMin || '0'} – ${distMax || '∞'} km`,
                onRemove: () => {
                    $('#dist-min, #dist-max').val('');
                    this.applyAdvancedFilters();
                }
            });
        }

        const tempsMax = $('#temps-max').val();
        if (tempsMax) {
            chips.push({
                label: `Temps max : ${tempsMax} min`,
                onRemove: () => {
                    $('#temps-max').val('');
                    this.applyAdvancedFilters();
                }
            });
        }

        const noteFilter = $('#note-filter').val();
        if (noteFilter) {
            chips.push({
                label: noteFilter === 'avec' ? 'Avec note' : 'Sans note',
                onRemove: () => {
                    $('#note-filter').val('');
                    this.applyAdvancedFilters();
                }
            });
        }

        if ($('#piolet-check').is(':checked')) {
            chips.push({
                label: 'Piolet requis',
                onRemove: () => {
                    $('#piolet-check').prop('checked', false);
                    this.applyAdvancedFilters();
                }
            });
        }

        if ($('#crampons-check').is(':checked')) {
            chips.push({
                label: 'Crampons requis',
                onRemove: () => {
                    $('#crampons-check').prop('checked', false);
                    this.applyAdvancedFilters();
                }
            });
        }

        if ($('#hivernal-check').is(':checked')) {
            chips.push({
                label: '❄️ Hivernal uniquement',
                onRemove: () => {
                    $('#hivernal-check').prop('checked', false);
                    this.applyAdvancedFilters();
                }
            });
        }

        chips.forEach((chip) => {
            const chipEl = $(`
                <span class="badge rounded-pill text-bg-light border d-inline-flex align-items-center gap-1 filter-chip">
                    ${this.escapeHtml(chip.label)}
                    <button type="button" class="btn-close" aria-label="Retirer ce filtre"></button>
                </span>
            `);
            chipEl.find('button').on('click', chip.onRemove);
            container.append(chipEl);
        });
    }

    /**
     * Réinitialise tous les filtres
     */
    clearAllFilters() {
        // Nettoie les filtres personnalisés
        this.removeDistanceFilter();
        this.removeAdvancedFilter();

        // Réinitialise l'état interne
        this.selectedCity = null;
        this.currentMaxDistance = null;
        this.distanceFilterActive = false;

        // Nettoie les champs DOM
        $('#global-search').val('');
        $('#advanced-filters input').val('');
        $('#advanced-filters select').val('');
        $('#advanced-filters input[type="checkbox"]').prop('checked', false);
        $('#depart-ville').val('');
        $('#distance-max').val('');
        $('#distance-info').text('');
        $('#ville-autocomplete').removeClass('show').empty();
        $('.region-btn').removeClass('active');
        this.selectedRegions = [];
        $('.niveau-btn').removeClass('active');
        this.selectedNiveaux = [];

        // Nettoie les filtres globaux
        $.fn.dataTable.ext.search = [];

        // Redessine la table si elle existe
        if (this.table) {
            this.table.search('').columns().search('').draw();
        }
    }
}
