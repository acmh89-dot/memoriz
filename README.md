# Memoriz

Une appli de fiches de révision très simple, pour les langues comme pour les autres matières. Vous importez une liste en deux colonnes, l'appli crée une fiche par ligne, et vous révisez jusqu'à ce que tout soit su.

**[Télécharger l'appli pour Android (version 1.3)](../../raw/main/Memoriz.apk)**

<img src="captures/accueil.png" width="260" alt="Accueil avec deux classeurs"> <img src="captures/revision.png" width="260" alt="Fiche de révision avec la réponse affichée">

## Installer

Il faut un téléphone ou une tablette sous Android 7 ou plus.

1. Sur le téléphone, touchez le lien de téléchargement ci-dessus.
2. Ouvrez le fichier `Memoriz.apk`.
3. Android demande d'autoriser l'installation depuis cette source : acceptez si vous faites confiance à cette page. Un avertissement peut s'afficher, car l'appli ne vient pas du Play Store.

Pour une mise à jour, installez la nouvelle version par-dessus l'ancienne, sans désinstaller : vos classeurs sont conservés.

## Utiliser

- **+** ajoute un classeur, à partir d'un PDF ou d'un fichier Word (.docx) en deux colonnes, ou d'une liste collée. Vous pouvez corriger les fiches avant d'enregistrer.
- **Colonne à deviner** choisit le sens de la révision.
- Révisez la **liste complète** ou seulement les **mots restants**.
- **✓** si vous savez, **✗** sinon. La réponse s'affiche, puis vous passez à la fiche suivante. Seules les fiches marquées ✗ restent à mémoriser.

Un PDF scanné ou fait de photos ne peut pas être lu : collez la liste à la place.

## Vos données

L'appli fonctionne hors ligne. Vos classeurs restent sur votre téléphone et ne sont envoyés nulle part par l'appli. Si vous la désinstallez, ils peuvent être perdus.

## Code

L'appli est une page web (`index.html`, `app.js`, `parse.js`) affichée par une petite application Android (`android/`). `android/build.py` fabrique le fichier d'installation. La lecture des PDF utilise [PDF.js](https://mozilla.github.io/pdf.js/), sous licence Apache 2.0 (`lib/LICENSE`).
