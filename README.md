<div align="center">

<img src="icon.svg" alt="" width="96">

# JSON XML Formatter

**Rend lisible un JSON ou un XML, montre où est l'erreur et répare les fautes courantes.**

[**Essayer en ligne ↗**](https://mazy06.github.io/json-xml-formatter/) · [Installation](#installation) · [Fonctionnalités](#fonctionnalités) · [Limites](#limites)

[![build](https://github.com/mazy06/json-xml-formatter/actions/workflows/build.yml/badge.svg)](https://github.com/mazy06/json-xml-formatter/actions/workflows/build.yml)
![Sans installation](https://img.shields.io/badge/installation-aucune-brightgreen)
![macOS · Windows · Linux](https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-lightgrey)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/texte-sombre.png">
  <img src="docs/texte-clair.png" alt="JSON mis en forme et coloré à côté du texte d'origine" width="850">
</picture>

</div>

## Pourquoi

Un JSON copié depuis un log tient sur une ligne, contient une virgule en trop, ou arrive entouré de `\"`. Les outils en ligne demandent de coller des données parfois confidentielles sur un site inconnu.

## Installation

Il n'y en a pas : [ouvre la version en ligne](https://mazy06.github.io/json-xml-formatter/) dans ton navigateur.

Pour l'utiliser sans connexion, [télécharge le projet](https://github.com/mazy06/json-xml-formatter/archive/refs/heads/main.zip), décompresse-le et ouvre `index.html` dans ton navigateur, sur macOS, Windows ou Linux.

Dans les deux cas, **ton texte ne quitte jamais ton ordinateur** : tout le travail se fait dans la page, qui n'envoie rien et ne contient aucun suivi.

## Fonctionnalités

- **Mise en forme immédiate** : indentation au choix, tri des clés, listes courtes sur une ligne, ou tout sur une seule ligne.
- **Erreurs expliquées** : la ligne, la colonne, la cause et un bouton pour y aller. Pour un XML, la balise restée ouverte est indiquée.
- **Réparation du JSON** : commentaires, virgules, guillemets simples ou absents, `True` et `None` de Python, crochets manquants, plusieurs objets à la suite. Chaque correction est listée pour que tu la relises.
- **Vue en arbre** : replie, cherche, et clique sur un élément pour copier son chemin (`$.commande.lignes[0].prix` ou `/facture/ligne[2]/@id`).
- **Texte échappé** : extrait le JSON ou le XML rangé dans une chaîne, comme `"{\"id\":1}"`.
- **Fichiers** : ouvre, dépose ou enregistre un fichier.

### Tes valeurs ne changent pas

Beaucoup d'outils transforment `9007199254740993` en `9007199254740992`, ou `1.10` en `1.1`. Ici, les nombres, les échappements et les entités XML sont recopiés tels quels. Un texte XML mélangé à des balises n'est pas réindenté, car les espaces en font partie.

## Limites

- Un XML invalide est expliqué, mais pas réparé automatiquement.
- Les schémas (XSD, JSON Schema) ne sont pas vérifiés.
- Au-delà de 600 000 caractères, le résultat s'affiche sans couleurs.
- Le dernier texte est gardé dans ton navigateur pour le retrouver. Le bouton **Effacer** le supprime.

## Développement

Les tests demandent Node.js 20 ou plus, sans rien installer :

```bash
node --test
```

`core.js` contient l'analyse et la mise en forme, `app.js` l'interface.
