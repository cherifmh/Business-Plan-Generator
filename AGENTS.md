# Maintenance documentaire

Toute modification fonctionnelle ayant une incidence sur les procédures utilisateur doit entraîner l’actualisation des passages concernés dans les guides français et arabe, le remplacement des captures obsolètes et la régénération des PDF téléchargeables. Privilégier une actualisation documentaire incrémentale. La procédure est décrite dans [docs/guides/README.md](docs/guides/README.md).

# Publication et branches Git

- `main` est la branche de production Vercel. Ne jamais y faire de force push. Après publication, vérifier le commit réellement déployé et le domaine de production.
- Avant chaque mise à jour de `main`, identifier la version stable en service sur Vercel et la sauvegarder sur `backup`. Archiver l’ancienne sauvegarde par un tag daté et vérifier les références publiées sur GitHub.
- Créer les branches temporaires selon les besoins. Après intégration et validation du déploiement, les supprimer une fois leurs travaux préservés et leurs usages vérifiés.
- Préserver les modifications locales et les versions historiques importantes. Publier les tags d’archivage avant de supprimer une branche qui contient des commits exclusifs.
