# Mannequin 3D réaliste

Corps **MakeHuman** (CC0) avec peau photographique, relief musculaire, yeux, sourcils, cils, cheveux courts et short en tissu,
rendu par **three.js** r170 (MIT). Un seul contexte WebGL est partagé par toutes les animations de l'appli.

| Élément | Source | Licence |
|---|---|---|
| Maillage, squelette, poids | dépôt GitHub `makehumancommunity/makehuman` | CC0 |
| Morphologies (`targets.npz`) | paquet PyPI `makehuman` 1.3.2 | CC0 |
| Peau, yeux, sourcils, cils | pack `makehuman_system_assets_cc0` | CC0 |
| Relief musculaire, brillance | pack `skins02_cc0`, *Aksel skin* de Mindfront | CC0 |
| Short | pack `pants03_ccby`, *Swimming trunks 01* de Mindfront (recoloré) | **CC BY 4.0** : garder le crédit affiché dans l'appli |

Packs : <https://static.makehumancommunity.org/assets/assetpacks.html>

## Reconstruire

1. `pip install numpy pillow scipy numba trimesh embreex` et `npm install three@0.170.0 esbuild@0.24.0`
2. Dans un dossier `mh/` : `3dobjs_base.obj`, `rigs_default.mhskel`, `rigs_default_weights.mhw`, `eyes_high-poly_high-poly.{obj,mhclo}`, `targets.npz`.
   Dans un dossier `packs/` : chaque zip décompressé dans un sous-dossier à son nom.
3. `python3 build_body.py mh packs sortie` : corps, masques musculaires, occlusion ambiante (lancer de rayons) et textures.
4. `esbuild entry.js --bundle --minify --format=iife --target=es2018 --outfile=sortie/three.bundle.js`, puis copier `real3.js` dans `sortie`.
5. `python3 patch_app.py ../../Muscu_maison.html sortie`

`real3.js` contient les matériaux (lumière diffusée sous la peau, pores, muscles qui s'allument et se contractent), le studio,
les poses (à partir de `AN.pose3`), les appuis au sol et la qualité adaptative. Sans WebGL, l'appli revient au mannequin vectoriel.

## Mouvements

`real3.js` part des positions clés de l'appli (`AN.pose3`) puis recalcule le corps en 3D : pieds, genoux et mains verrouillés sur leurs appuis
(cinématique inverse), colonne articulée, omoplates, regard, transfert du poids. Chaque cycle est précalculé à 30 images/s, lissé et bouclé
(`bakeStep`, `playPose`). Les réglages propres à un exercice sont dans la table `FX`.

`node mesure_mouvements.js <Muscu_maison.html> 0 1` liste les exercices avec un à-coup, une rotation brusque ou un pied d'appui qui glisse
(ajouter `raw` pour mesurer avant lissage).
