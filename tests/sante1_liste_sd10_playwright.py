"""SD-10 : note avec un signe grave = « Signe grave. Appelle Xavier ou Kevin maintenant. » tout de suite, même sans réseau ;
   au retour du réseau, la réponse du serveur s'affiche à la prochaine ouverture de l'écran.
   python3 tests/sante1_liste_sd10_playwright.py"""
import time
from sante1_liste_commun import GRAVE, Test, jour, liste, vache

REP_GRAVE = {'statut': 'compris', 'note_id': 'N1', 'texte_propre': 'Couchée, ne mange plus.', 'categorie': 'grave', 'date_depart': None, 'actions': ['prevenir'],
             'prevenir': ['Kevin', 'Xavier'], 'message': "C'est grave : fais le diagnostic maintenant (essai).", 'delai_viande': None}
REP_VUE = {'statut': 'compris', 'note_id': 'N2', 'texte_propre': 'Déjà vue.', 'categorie': 'deja_vue', 'date_depart': None, 'actions': [], 'prevenir': [],
           'message': "C'est noté : déjà vue (essai).", 'delai_viande': None}


def main():
    T = Test('sante1_liste_sd10')
    L = lambda: liste([vache('8801'), vache('8802'), vache('8803')])
    carte = lambda p, n: p.locator(f'.vache.bv[data-n="{n}"]')
    repondre = lambda d: REP_GRAVE if 'ne mange plus' in d.get('texte', '') else REP_VUE

    def ecrire(p, n, texte, attendre=600):
        carte(p, n).locator('[data-act=note]').click(); carte(p, n).locator('.bv-note textarea').fill(texte)
        carte(p, n).locator('[data-envoyer]').click(); p.wait_for_timeout(attendre)

    # 1. sans réseau
    c, p, m = T.telephone(L(), reponses={'assistant.note': repondre})
    c.set_offline(True)
    ecrire(p, '8801', 'Couchée, ne mange plus')
    t = carte(p, '8801').inner_text()
    T.note(GRAVE in t and p.locator('.alert.b', has_text=GRAVE).count() == 1, f'sans réseau : « {GRAVE} » en rouge')
    T.note('Pas de réseau : note gardée' in t, 'sans réseau : la note est gardée, et c\'est dit')
    ecrire(p, '8802', 'pas couchée, elle va bien')
    T.note(GRAVE not in carte(p, '8802').inner_text(), 'sans réseau : « pas couchée » n\'est pas grave')
    T.propre(p, 'sans réseau')
    T.rouvrir(p)
    T.note(GRAVE in carte(p, '8801').inner_text() and carte(p, '8801').locator('[data-act=temps]').count() == 1, 'écran rouvert sans réseau : la carte le dit encore, températures puis diagnostic')
    T.note(GRAVE not in carte(p, '8802').inner_text() and not any(a.get('action') == 'assistant.note' for a in m['appels']), 'rien d\'autre ne change, rien n\'est encore parti')

    # 2. le réseau revient pendant que la personne est ailleurs ; la réponse est là à la prochaine ouverture
    p.evaluate("location.hash = 'messages'"); p.wait_for_timeout(300)
    c.set_offline(False); p.evaluate("window.dispatchEvent(new Event('online'))"); p.wait_for_timeout(1500)
    envois = [a for a in m['appels'] if a.get('action') == 'assistant.note']
    T.note(sorted(a['animal'] for a in envois) == ['8801', '8802'], 'retour du réseau : les 2 notes sont parties, une fois chacune')
    p.evaluate("location.hash = 'm/vaches_voir'"); T.pret(p)
    r = p.locator('#v-module').inner_text()
    T.note('Réponse à ta note · 8801' in r and REP_GRAVE['message'] in r, 'prochaine ouverture : la réponse du serveur sur la 8801')
    T.note('Réponse à ta note · 8802' in r and REP_VUE['message'] in r, 'prochaine ouverture : la réponse du serveur sur la 8802')
    T.note('gardée sur le téléphone' not in r, 'plus de « note gardée sur le téléphone »')
    T.propre(p, 'réponses')
    p.evaluate("(() => { const k = 'arvorik_s6_att_rep', l = JSON.parse(localStorage.getItem(k)); l.forEach(x => { x.vu -= 31 * 60000; }); localStorage.setItem(k, JSON.stringify(l)); })()") if 'Réponse à ta note' in r else None
    T.rouvrir(p)
    T.note('Réponse à ta note' not in T.texte(p), 'réponse vue depuis plus de 30 min : elle ne s\'affiche plus'); c.close()

    # 3. avec du réseau, serveur lent puis serveur qui refuse : la phrase n'attend pas la réponse
    def lent(d): time.sleep(1.5); return REP_GRAVE
    c, p, m = T.telephone(L(), reponses={'assistant.note': lent})
    carte(p, '8803').locator('[data-act=note]').click(); carte(p, '8803').locator('.bv-note textarea').fill('elle est couchée')
    # clic et lecture 150 ms plus tard dans la même commande : le faux serveur, lui, dort 1,5 s
    vite = p.evaluate("""() => { const v = document.querySelector('.vache.bv[data-n="8803"]'); v.querySelector('[data-envoyer]').click();
        return new Promise(ok => setTimeout(() => ok(v.innerText), 150)); }""")
    T.note(GRAVE in vite and 'Envoi…' in vite, 'avec du réseau : la phrase s\'affiche pendant l\'envoi, avant la réponse')
    p.wait_for_timeout(2200)
    t = carte(p, '8803').inner_text(); T.note(GRAVE in t and REP_GRAVE['message'] in t, 'puis avec la réponse du serveur'); c.close()
    c, p, m = T.telephone(L(), pannes=['assistant.note'])
    ecrire(p, '8803', 'elle est couchée')
    T.note(GRAVE in carte(p, '8803').inner_text() and 'Panne inventée' in carte(p, '8803').inner_text(), 'le serveur refuse la note : la phrase reste'); c.close()

    # 4. note ordinaire : rien de plus
    c, p, m = T.telephone(L(), reponses={'assistant.note': repondre})
    ecrire(p, '8801', 'déjà vue, tout va bien')
    T.note(GRAVE not in T.texte(p) and REP_VUE['message'] in T.texte(p) and p.locator('.bv-rep').count() == 0, 'note ordinaire avec réseau : comme avant'); c.close()
    T.fin()


if __name__ == '__main__':
    main()
