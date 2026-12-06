/* =====================================================================
   Equipe.gs – module « Équipe » (v0.5, 06/12/2026) : pour Xavier (responsable d'équipe) et Kevin, pensé pour l'ordinateur.
   - Qui fait quoi aujourd'hui (postes du planning), avancement (faits / total), retards (reportées d'hier, heure passée).
   - Saisies des salariés « à valider » (file générique de Api.gs : un module marque une écriture avec _a_valider) :
     Xavier valide ou refuse (avec quelques mots ; la personne reçoit un message).
   Toutes les actions : Kevin ou un responsable (réglage equipe.responsables). Utilise Journee.gs (tâches du jour).
   ===================================================================== */
function mod_equipe_roles_() { return ["salarie", "chauffeur", "kevin"]; }

function mod_equipe_jour_(u, p) {
  responsableSeulApi_(u);
  if (typeof jr_contexte_ !== "function") throw new Error("Ma journée pas installée (Journee.gs).");
  var iso = jr_iso_(new Date()), c = jr_contexte_(iso);
  var dansTest = jr_personnesConcernees_();
  var personnes = personnesApi_(false).filter(function (x) { return JR_ROLES_JOURNEE.indexOf(x.role) >= 0; }).map(function (x) {
    var r = jr_tachesPour_(c, x.prenom), siennes = r.taches.filter(function (t) { return t.owner !== "équipe"; });
    return { prenom: x.prenom, role: x.role, postes: r.postes, taches: siennes,
      faits: siennes.filter(function (t) { return t.fait; }).length, total: siennes.length,
      retards: siennes.filter(function (t) { return t.etat === "retard"; }).length, urgents: siennes.filter(function (t) { return t.etat === "urgent"; }).length,
      horsTest: !dansTest.some(function (d) { return jr_meme_(d.prenom, x.prenom); }) };
  });
  var equipe = jr_tachesDuJour_(c).filter(function (t) { return t.owner === "équipe"; }).map(function (t) { var y = JSON.parse(JSON.stringify(t)); y.etat = jr_etat_(c, y); return y; });
  var roles = Object.keys(c.planning.roles).map(function (k) { return { id: k, titre: jr_titrePoste_(c, k), qui: c.planning.roles[k] }; });
  var retards = personnes.reduce(function (s, x) { return s + x.retards; }, 0) + equipe.filter(function (t) { return t.etat === "retard"; }).length;
  return { date: iso, heure: jr_hm_(new Date()), planning: { source: c.planning.source, erreur: c.planning.erreur, roles: roles }, personnes: personnes, equipe: equipe,
    retards: retards, aValider: aValiderCompteApi_(), alertes: jr_alertesPour_(u), responsables: responsablesApi_(),
    semaineTest: semaineTestListeApi_() };
}
function mod_equipe_a_valider_(u, p) { responsableSeulApi_(u); return { liste: aValiderListeApi_(!!p.tout) }; }
/* {id, decision: "valide" | "refuse", remarque} */
function mod_equipe_valider_(u, p) { return aValiderDeciderApi_(u, String(p.id || ""), String(p.decision || ""), p.remarque); }
/* alertes pour Ma journée des responsables : saisies à valider */
function mod_equipe_alertes_(u) {
  if (!estResponsableApi_(u)) return [];
  var n = aValiderCompteApi_();
  return n ? [{ niveau: "jaune", texte: n + " saisie" + (n > 1 ? "s" : "") + " de salarié" + (n > 1 ? "s" : "") + " à valider", lien: "equipe?onglet=valider", id: "a_valider" }] : [];
}
