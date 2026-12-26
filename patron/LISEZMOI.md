# Atelier patron

Idée (photos, croquis, texte), mesures, croquis corrigé en boucle, matière, image par Nano Banana 3, patron PDF à l'échelle 1, demande à une couturière.
Maquette : aucun patron n'a encore été cousu, faire une toile d'essai.

## Installation (Android, Chrome)
1. Ouvrir https://chariftribak.github.io/gadgets/patron/
2. Menu ⋮ → « Installer l'application ».
3. Au premier appel à l'IA, entrer le code d'accès.

## Fichiers
- `index.html` : écrans. `engine.js` : calcul des patrons et PDF. `techniques.js` : bibliothèque de techniques (poches, découpes, volants, ouvertures…). `catalogue.js` : liste des vêtements.
- `config.js` : adresse du relais, sans secret.
- `serveur/` : copie du relais déployé sur Supabase (projet atelier-patron, fonction `atelier`).

## Secrets, dans Supabase uniquement
- `GEMINI_API_KEY` : clé Gemini payante.
- `CODE_ACCES` : 8 caractères minimum. Le changer coupe l'accès à tous les appareils.
- Facultatifs : `MODELE_ANALYSE` (gemini-3.8-flash), `MODELE_IMAGE` (gemini-nano-banana-3).

Limites par jour pour tout le site : 300 analyses, 40 images (constante QUOTA dans `serveur/index.ts`).

## Ajouter une technique
Une entrée dans `T`, fichier `techniques.js` : nom, modèles concernés, paramètres, puis une fonction `silhouette` (change la forme), `interieur` (coupe les pièces) ou `ajout` (pose dessus). L'IA et l'écran « Réglages fins » la découvrent seuls.

## Bases et techniques ajoutées

`bases.js` se charge après `techniques.js`. Il ajoute 5 bases (corsage à manches montées, jupe froncée, couvre-chef, bagagerie, petit accessoire) et 17 techniques, soit 13 bases et 40 techniques au total. Une base fournit `trace` (pièces), `vue` (croquis) et, si besoin, `genres` (tailles propres à chaque genre).

## Forme et contrôle des modifications

Le réglage `forme` et la technique `contour` (points ou trait fermé) redessinent sacs, pièces plates, maniques et paniers ; soufflets et fonds se recalculent. Après chaque demande, `empreinte()` compare les pièces avant et après : si le tracé n'a pas bougé, l'IA est relancée une fois, puis l'échec est affiché. L'écran liste les changements constatés, pas ceux annoncés par l'IA.

## Asymétrie

`asymetrie` (ourlet en biais, une épaule, une manche, rabat, coupe libre) passe en dernier, phase `asym` : les pièces au pli sont dépliées, recoupées, et le dos est inversé par rapport au devant. `clips` cache la même zone sur le croquis. Les pièces dépliées ont leur propre plan de coupe, `planPlat`. `plongeant` vaut pour toutes les jupes et robes, `contour` accepte `symetrie: non`, `piece_libre` accepte des points.
