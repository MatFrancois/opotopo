/**
 * Point d'entrée principal de l'application
 */

(async function initApp() {
    try {
        // Initialise le gestionnaire de table
        const tableManager = new TableManager();
        
        // Charge les données
        console.log('Chargement des données...');
        await tableManager.loadData();
        
        // Remplit le tableau HTML
        console.log('Remplissage de la table...');
        tableManager.populateTable();
        
        // Initialise DataTables
        console.log('Initialisation de DataTables...');
        const table = tableManager.initializeDataTable();

        // Initialise le gestionnaire de filtres
        const filterManager = new FilterManager(table);
        await filterManager.initializeFilters();

        // Crée les boutons de région
        const regions = tableManager.getUniqueRegions();
        filterManager.createRegionButtons(regions);

        // Crée les boutons de niveau
        const niveaux = tableManager.getUniqueNiveaux();
        filterManager.createNiveauButtons(niveaux);

        // Remplit le sélecteur multiple de vallées
        const vallees = tableManager.getUniqueVallees();
        filterManager.populateValleesSelector(vallees);

        // Met à jour le compteur de résultats et les chips à chaque redessin
        table.on('draw.dt', () => filterManager.updateResultsBar());
        filterManager.updateResultsBar();

        // Met à jour les traces GPX affichées sur la minimap à chaque redessin
        table.on('draw.dt', () => {
            if (typeof window.updateMinimapGpx === 'function') {
                // Petit délai pour laisser le DOM se mettre à jour
                setTimeout(() => window.updateMinimapGpx(), 100);
            }
        });

        // Initialise les tooltips Bootstrap (en-têtes de colonnes)
        document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((el) => new bootstrap.Tooltip(el));

        console.log('Application initialisée avec succès!');
        
    } catch (error) {
        console.error('Erreur lors de l\'initialisation de l\'application:', error);
        
        // Affiche un message d'erreur à l'utilisateur
        const errorMessage = document.createElement('div');
        errorMessage.className = 'alert alert-danger m-3';
        errorMessage.role = 'alert';
        errorMessage.innerHTML = `
            <h4 class="alert-heading">Erreur de chargement</h4>
            <p>Une erreur s'est produite lors du chargement des données. Veuillez rafraîchir la page.</p>
            <hr>
            <p class="mb-0"><small>${error.message}</small></p>
        `;
        document.body.insertBefore(errorMessage, document.body.firstChild);
    }
})();
