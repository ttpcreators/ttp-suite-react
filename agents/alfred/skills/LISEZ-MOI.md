# Les skills d'Alfred

Copiées dans `~/Code/TTPAlfred/.claude/skills/` par `installer.sh`, donc chargées par Claude quand Alfred travaille. Alfred s'en sert selon la section « Tes skills » de son `CLAUDE.md`.

| Skill | Source | Licence |
|---|---|---|
| influencer-marketing, cold-email, sales-enablement, offers, prospecting, copy-editing, pricing, marketing-psychology, competitor-profiling, co-marketing, events, social, copywriting, customer-research (copywriting et customer-research le 20 décembre 2026, avec leur note « Pour Alfred » en bas ; social le 1er décembre 2026, pour LinkedIn, avec sa note « Pour Alfred » ; ces cinq avec une note « Pour Alfred » en bas, 18 novembre 2026 ; prospecting et cold-email aussi, 27 novembre 2026 : mode soutien de Gianni, FullEnrich seulement, file d'envoi) | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | MIT, voir `LICENSE-marketingskills` |
| ig-dm, ig-caption, ig-profile, ig-audit, ig-reply, ig-comment, ig-carousel, ig-story, ig-plan (sans le script `caption.py`, avec une note « Pour Alfred » en bas) | [Jakeschincariol/instagram-agent-skill](https://github.com/Jakeschincariol/instagram-agent-skill) | MIT, voir `LICENSE-instagram-agent-skill` |
| humaniseur (1er janvier 2027 : la méthode de humanizer 4.0.0 réécrite en français pour la voix de Marc, avec les tics relevés dans ses vrais mails) | [blader/humanizer](https://github.com/blader/humanizer) | MIT, voir `LICENSE-humanizer` |
| revue-contrat (note « Pour Alfred » en bas, 23 novembre 2026) | [evolsb/claude-legal-skill](https://github.com/evolsb/claude-legal-skill) | MIT, voir `LICENSE-claude-legal-skill` |
| nda-review, escalation-flagger, ip-clause-review, cease-desist, takedown, demand-received, demand-draft (copiées du pack d'Anthropic, modifiées le 23 novembre 2026 par l'ajout d'une note « Pour Alfred » en bas : droit français, playbook de TTP) | [anthropics/claude-for-legal](https://github.com/anthropics/claude-for-legal) | Apache 2.0, voir `LICENSE-claude-for-legal` |
| comptable (consignes, références et modèles de facturation seulement, sans les scripts) | [romainsimon/paperasse](https://github.com/romainsimon/paperasse) | MIT, voir `LICENSE-paperasse` |
| ffmpeg-skill (SKILL.md, scripts et références, sans les démos ni le site ; note « Pour Alfred » en bas, 27 novembre 2026 : seulement la mesure des vidéos) | [kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) | MIT, voir `LICENSE-ffmpeg-skill` |

Le dépôt est public : n'ajouter ici qu'une skill dont la licence permet la publication et qui ne contient aucune donnée personnelle ni secret.

Les skills faites pour Marc (hooks-viraux, structure-script, conseil, et ses métiers écrits sur mesure le 18 novembre 2026 : talent-manager, ceo-agence, prix-influence-france, loi-influence, marketing-agence, chef-de-cabinet) ne sont PAS dans ce dépôt public : elles sont rangées dans la base (table `agent.skills_privees`, lisible du seul serveur) et le pont `alfred-pont` les remet à l'iMac, qui les écrit dans `.claude/skills/`.
