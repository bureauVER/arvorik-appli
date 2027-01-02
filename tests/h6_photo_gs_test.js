/* Santé, tâche 27 : la photo envoyée par le micro-écran (action existante sante.photo) : gardée avec la vache, une seule fois
   même rejouée, et retrouvée par Kevin (sante.photos_animal). Vache INVENTÉE. node tests/h6_photo_gs_test.js */
'use strict';
const S = require('./sante2_commun.js');
const g = S.monde();
const photo = {_ecriture: true, _id: 'ph_essai1', id: 's_essai', cle: 'LAIT', animal: '9801', base64: Buffer.from('image inventee').toString('base64'), type: 'image/jpeg'};
S.bloc('envoi', () => {
  const r = g.appel(S.E, 'sante.photo', Object.assign({}, photo));
  S.ok(r.ok && r.enregistre, 'un salarié envoie la photo ' + JSON.stringify(r));
  const r2 = g.appel(S.E, 'sante.photo', Object.assign({}, photo));
  S.ok(r2.ok, 'rejouée : acceptée sans erreur');
  const v = g.appel(S.K, 'sante.photos_animal', {numero: '9801'});
  S.ok(v.ok && v.photos.length === 1, 'Kevin la voit, une seule fois ' + JSON.stringify(v).slice(0, 200));
  const x = (v.photos || [])[0] || {};
  S.ok(x.etape === 'LAIT' && x.prenom === 'Elise' && x.animal === '9801' && x.soin === 's_essai' && x.lien, 'avec la vache, le genre de photo, qui, et le lien Drive');
});
S.fin('h6_photo_gs_test');
