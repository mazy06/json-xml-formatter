<div align="center">

<img src="icon.svg" alt="" width="96">

# JSON XML Formatter

**Rend lisible un JSON ou un XML, répare les fautes courantes, compare deux versions et vérifie un JSON Schema.**

[**Essayer en ligne ↗**](https://mazy06.github.io/json-xml-formatter/) · [Installation](#installation) · [Fonctionnalités](#fonctionnalités) · [Limites](#limites)

[![build](https://github.com/mazy06/json-xml-formatter/actions/workflows/build.yml/badge.svg)](https://github.com/mazy06/json-xml-formatter/actions/workflows/build.yml)
![Sans installation](https://img.shields.io/badge/installation-aucune-brightgreen)
![macOS · Windows · Linux](https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-lightgrey)
[![Licence MIT](https://img.shields.io/badge/licence-MIT-lightgrey)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/texte-sombre.png">
  <img src="docs/texte-clair.png" alt="JSON mis en forme et coloré à côté du texte d'origine" width="850">
</picture>

[Application de bureau](https://github.com/mazy06/json-xml-formatter/releases/tag/desktop-1.0.0) · [Code signing policy](CODE_SIGNING.md)

</div>

## Pourquoi

Un JSON copié depuis un log tient sur une ligne, contient une virgule en trop, ou arrive entouré de `\"`. Les outils en ligne demandent de coller des données parfois confidentielles sur un site inconnu.

## Installation

Il n'y en a pas : [ouvre la version en ligne](https://mazy06.github.io/json-xml-formatter/) dans ton navigateur.

Pour l’utiliser hors ligne, télécharge [l’application Windows ou macOS](https://mazytoufik.com/projets/json-xml-formatter#installation).

Dans les deux cas, **ton texte ne quitte jamais ton ordinateur** : tout le travail se fait dans la page, qui n'envoie rien et ne contient aucun suivi.

## Fonctionnalités

- **Mise en forme immédiate** : indentation au choix, tri des clés, listes courtes sur une ligne, ou tout sur une seule ligne.
- **Erreurs expliquées** : la ligne, la colonne, la cause et un bouton pour y aller. Pour un XML, la balise restée ouverte est indiquée.
- **Réparation du JSON** : commentaires, virgules, guillemets simples ou absents, `True` et `None` de Python, crochets manquants, plusieurs objets à la suite. Chaque correction est listée pour que tu la relises.
- **Vue en arbre** : replie, cherche, et clique sur un élément pour copier son chemin (`$.commande.lignes[0].prix` ou `/facture/ligne[2]/@id`).
- **Comparaison** : colle une deuxième version, et vois ce qui a été ajouté, retiré ou modifié, en JSON comme en XML. L'ordre des clés et l'écriture des nombres (`1.10` ou `1.1`) ne comptent pas. Un élément de liste est retrouvé grâce à son `id`.
- **JSON Schema** : colle un schéma, et chaque erreur est expliquée avec sa ligne et son chemin.
- **Texte échappé** : extrait le JSON ou le XML rangé dans une chaîne, comme `"{\"id\":1}"`.
- **Fichiers** : ouvre, dépose ou enregistre un fichier.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/comparer-sombre.png">
  <img src="docs/comparer-clair.png" alt="Deux versions d'un JSON comparées, avec chaque valeur ajoutée, retirée ou modifiée" width="850">
</picture>

### Tes valeurs ne changent pas

Beaucoup d'outils transforment `9007199254740993` en `9007199254740992`, ou `1.10` en `1.1`. Ici, les nombres, les échappements et les entités XML sont recopiés tels quels. Un texte XML mélangé à des balises n'est pas réindenté, car les espaces en font partie.

## Limites

- Un XML invalide est expliqué, mais pas réparé automatiquement.
- Les schémas XML (XSD) ne sont pas vérifiés. Pour JSON Schema, `unevaluatedProperties` et les schémas placés à une autre adresse ne le sont pas non plus : la page les liste.
- Au-delà de 600 000 caractères, le résultat s'affiche sans couleurs.
- Le dernier texte est gardé dans ton navigateur pour le retrouver. Le bouton **Effacer** le supprime.

## Développement

Les tests demandent Node.js 20 ou plus, sans rien installer :

```bash
node --test
```

`core.js` contient l'analyse et la mise en forme, `check.js` la comparaison et le schéma, `app.js` l'interface.

## Licence

[MIT](LICENSE)
