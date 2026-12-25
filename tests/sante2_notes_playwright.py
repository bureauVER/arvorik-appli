"""Santé 2 (B) : une note ne s'affiche qu'UNE fois. Vaches INVENTÉES (9865 joue la 6465 : elle « s'aggrave »).
   La liste a la forme de santeAttentionPour_ : derniere_note sans texte dicté ; notes (avec texte dicté) pour la direction seulement.
   python3 tests/sante2_notes_playwright.py"""
import sys
from sante2_commun import Essai, att, iso, liste, vache

CAS = [('9865', "s'aggrave"), ('9866', 'grave, dans la liste'), ('9867', 'note grave'), ('9868', 'vue'), ('9869', 'réformée'), ('9870', 'plus dans la liste')]


def monde(qui):
    direction = qui in ('Kevin', 'Xavier')
    vaches, vues = [], []
    for n, _ in CAS:
        base = {'quand': iso(20), 'fait_le': iso(20), 'prenom': 'Elise', 'motif': 'note', 'statut': 'compris', 'categorie': 'a_surveiller',
                'texte_propre': f'Reecrit {n}.', 'date_depart': ''}
        trace = dict(base, texte=f'dicte {n} brut', source='vocal', message='Note prise.', actions=[])
        ancienne = dict(trace, quand=iso(44), texte=f'avant {n} brut', texte_propre=f'Ancienne {n}.')
        notes = [ancienne, trace] if direction else []
        a = att('Suspicion mammite · avant droit', derniere_note=base, notes=notes)
        if n == '9865':
            a.update(etat='aggrave', aggrave={'raisons': ['lait à 62 % de sa normale'], 'depuis': {'quand': base['quand'], 'prenom': 'Elise'}},
                     temperatures_obligatoires=True, diagnostic_obligatoire=True, note_possible=False)
        if n == '9866':
            a.update(gravite='grave', diagnostic_obligatoire=True)
        if n == '9867':
            a.update(etat='grave_note', gravite='grave', temperatures_obligatoires=True, diagnostic_obligatoire=True, note_possible=False)
        if n in ('9865', '9866', '9867'):
            vaches.append(vache(n, attention=a))
        elif n != '9870' or direction:
            vues.append({'numero': n, 'etat': {'9868': 'vue', '9869': 'sortie', '9870': 'hors_liste'}[n], 'derniere': base, 'notes': notes})
    return liste(vaches, attention_vues=vues)


def main():
    T = Essai('sante2_notes')
    for qui in ('Kevin', 'Xavier', 'Elise'):
        c, p, m = T.ouvrir(monde(qui), qui=qui)
        p.evaluate("document.querySelectorAll('details.bv-vues').forEach(d => d.open = true)")
        zone = lambda n: f'.vache.bv[data-n="{n}"]' if n in ('9865', '9866', '9867') else f'.bv-vue[data-n="{n}"]'
        lire = lambda n: p.locator(zone(n)).inner_text()
        cas = [x for x in CAS if x[0] != '9870' or qui != 'Elise']
        for n, etat in cas:
            t = lire(n)
            T.note(t.count(f'Reecrit {n}') + t.count(f'dicte {n}') == 1 and t.count(f'Reecrit {n}') == 1,
                   f'{qui} · {n} {etat} : la note est écrite une seule fois, réécrite, sans rien ouvrir (réécrite {t.count(f"Reecrit {n}")}, dictée {t.count(f"dicte {n}")})')
        if qui == 'Kevin':
            T.capture(p, 'note_une_fois_kevin', sur=zone('9865'))
        if qui == 'Elise':
            T.capture(p, 'note_une_fois_salarie', sur=zone('9865'))
        # tout ouvrir, sauf « Texte dicté »
        p.evaluate("document.querySelectorAll('#v-module details:not(.bv-dicte)').forEach(d => d.open = true)")
        for n, etat in cas:
            t = lire(n)
            T.note(t.count(f'Reecrit {n}') == 1 and t.count(f'dicte {n}') == 0, f'{qui} · {n} {etat} : notes ouvertes, pas de 2e fois (réécrite {t.count(f"Reecrit {n}")}, dictée {t.count(f"dicte {n}")})')
            avant = t.count(f'Ancienne {n}')
            T.note(avant == (0 if qui == 'Elise' else 1), f'{qui} · {n} : la note d\'avant ' + ('cachée au salarié' if qui == 'Elise' else 'accessible, une ligne'))
        p.evaluate("document.querySelectorAll('#v-module details').forEach(d => d.open = true)")
        for n, etat in cas:
            t = lire(n)
            T.note(t.count(f'dicte {n}') == (0 if qui == 'Elise' else 1), f'{qui} · {n} : texte dicté d\'origine ' + ('pas montré' if qui == 'Elise' else 'accessible, une fois'))
        if qui == 'Kevin':
            T.capture(p, 'note_texte_dicte_kevin', sur=zone('9865'))
        T.large(p, qui)
        c.close()
    # note en attente : la direction lit le texte dicté, le salarié « Claude la relira »
    for qui, attendu in (('Kevin', 'dicte 9871 brut'), ('Elise', 'Note gardée')):
        dn = {'quand': iso(1), 'prenom': 'Elise', 'motif': 'note', 'statut': 'en_attente', 'texte_propre': '', 'categorie': None}
        notes = [dict(dn, texte='dicte 9871 brut', source='vocal')] if qui == 'Kevin' else []
        c, p, m = T.ouvrir(liste([vache('9871', attention=att('À examiner', etat='en_attente', derniere_note=dn, notes=notes))]), qui=qui)
        p.evaluate("document.querySelectorAll('#v-module details:not(.bv-dicte)').forEach(d => d.open = true)")
        t = p.locator('.vache.bv[data-n="9871"]').inner_text()
        T.note(t.count(attendu) == 1 and 'Claude la relira' in t, f'{qui} · note en attente : « {attendu} » une fois')
        c.close()
    T.fin()


main()
