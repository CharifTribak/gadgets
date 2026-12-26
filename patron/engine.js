/* Moteur de patronage : tout est calculé ici, en millimètres. Claude ne trace rien, il choisit des réglages. */
const Moteur = (() => {
  const P = (x, y) => ({ x, y });
  const add = (a, b, k = 1) => P(a.x + b.x * k, a.y + b.y * k);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const long = pts => pts.slice(1).reduce((s, p, i) => s + dist(p, pts[i]), 0);
  const cub = (a, b, c, d, n = 28) => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return P(u*u*u*a.x + 3*u*u*t*b.x + 3*u*t*t*c.x + t*t*t*d.x, u*u*u*a.y + 3*u*u*t*b.y + 3*u*t*t*c.y + t*t*t*d.y);
  });
  const quad = (a, c, d, n) => cub(a, P(a.x + (c.x - a.x) * 2 / 3, a.y + (c.y - a.y) * 2 / 3), P(d.x + (c.x - d.x) * 2 / 3, d.y + (c.y - d.y) * 2 / 3), d, n);
  const arc = (r, a0, a1, n = 60) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return P(Math.sin(a) * r, Math.cos(a) * r); });
  const surCourbe = (pts, d) => {
    for (let i = 1; i < pts.length; i++) { const l = dist(pts[i], pts[i - 1]); if (l && d <= l) return add(pts[i - 1], P((pts[i].x - pts[i - 1].x) / l, (pts[i].y - pts[i - 1].y) / l), d); d -= l; }
    return pts[pts.length - 1];
  };
  const rect = (w, h, t = {}) => [
    { t: t.haut || 'couture', pts: [P(0, 0), P(w, 0)] }, { t: t.droite || 'couture', pts: [P(w, 0), P(w, h)] },
    { t: t.bas || 'couture', pts: [P(w, h), P(0, h)] }, { t: t.gauche || 'couture', pts: [P(0, h), P(0, 0)] }];

  /* Marges : chaque arête est décalée de sa propre valeur, puis on recoupe les arêtes voisines. */
  function marges(segs, v) {
    const E = [];
    segs.forEach(s => s.pts.slice(1).forEach((b, i) => { const a = s.pts[i]; if (dist(a, b) > .05) E.push({ a, b, s: v[s.t] ?? v.couture }); }));
    const off = E.map(e => { const l = dist(e.a, e.b), n = P((e.b.y - e.a.y) / l, -(e.b.x - e.a.x) / l); return { a: add(e.a, n, e.s), b: add(e.b, n, e.s), d: P((e.b.x - e.a.x) / l, (e.b.y - e.a.y) / l), s: e.s }; });
    const out = [];
    off.forEach((e, i) => {
      const p = off[(i + off.length - 1) % off.length], cr = p.d.x * e.d.y - p.d.y * e.d.x;
      if (Math.abs(cr) < .02) { if (Math.abs(p.s - e.s) > .1) out.push(p.b); out.push(e.a); return; }
      const t = ((e.a.x - p.a.x) * e.d.y - (e.a.y - p.a.y) * e.d.x) / cr, q = add(p.a, p.d, t);
      if (dist(q, e.a) > (Math.min(e.s, p.s) ? 4 : 12) * Math.max(e.s, p.s, 5)) out.push(p.b, e.a); else out.push(q);
    });
    return out;
  }
  /* Une marge ne dépasse jamais le pli du tissu, qui est en x = 0. */
  const croisee = p => { const n = p.length, o = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (!i && j === n - 1) continue; const a = p[i], b = p[(i + 1) % n], c = p[j], d = p[(j + 1) % n]; if (o(a, b, c) * o(a, b, d) < -.01 && o(c, d, a) * o(c, d, b) < -.01) return true; } return false; };
  const auPli = poly => { const o = []; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; if (a.x >= -.01) o.push(a); if ((a.x < -.01) !== (b.x < -.01)) { const k = a.x / (a.x - b.x || 1e-9); o.push(P(0, a.y + (b.y - a.y) * k)); } }); return o; };
  const boite = pts => { const x = pts.map(p => p.x), y = pts.map(p => p.y), a = Math.min(...x), b = Math.min(...y); return { x: a, y: b, w: Math.max(...x) - a, h: Math.max(...y) - b }; };
  const centre = pts => { let A = 0, x = 0, y = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], c = p.x * q.y - q.x * p.y; A += c; x += (p.x + q.x) * c; y += (p.y + q.y) * c; }); return P(x / (3 * A), y / (3 * A)); };
  const aire = pts => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;
  const dedans = (p, poly) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) r = !r; } return r; };

  const R = (id, nom, min, max, def, pas = 1, unite = 'cm') => ({ id, nom, min, max, def, pas, unite });
  const C = (id, nom, choix, def) => ({ id, nom, choix, def });
  const ceinture = (tour, haut = 35) => ({ nom: 'Ceinture', coupe: '1 fois + entoilage', nb: 1, segs: rect(haut * 2, tour + 30), lignes: [{ pts: [P(haut, 0), P(haut, tour + 30)], s: 'pliure' }], crans: [[P(0, 30), P(-1, 0)], [P(0, 30 + tour / 2), P(-1, 0)]] });
  const ok = (nom, vrai, detail) => ({ nom, ok: vrai, detail });
  const cm = v => (Math.round(v) / 10).toLocaleString('fr-FR') + ' cm';

  const MODELES = {
    trapeze: {
      nom: 'Jupe trapèze', mesures: ['taille', 'hanches'], tissu: 'Denim léger', niveau: 'Intermédiaire',
      reglages: [R('longueur', 'Longueur', 35, 95, 55), R('evasement', 'Évasement par côté', 0, 14, 5), R('aisance', 'Aisance aux hanches', 2, 12, 4)],
      questions: [
        { question: 'Où doit tomber l’ourlet ?', options: [{ label: 'Au-dessus du genou', reglages: { longueur: 45 } }, { label: 'Au genou', reglages: { longueur: 57 } }, { label: 'Mi-mollet', reglages: { longueur: 75 } }] },
        { question: 'Quelle ampleur en bas ?', options: [{ label: 'Presque droite', reglages: { evasement: 2 } }, { label: 'Trapèze', reglages: { evasement: 6 } }, { label: 'Très évasée', reglages: { evasement: 12 } }] },
        { question: 'Des poches ? En biais, dans la couture, plaquées ?', options: [{ label: 'Oui', reglages: {} }, { label: 'Non', reglages: {} }] }],
      fournitures: r => ['Fermeture invisible 22 cm', 'Entoilage thermocollant pour la ceinture', '1 bouton ou 1 agrafe'],
      gamme: r => ['Thermocoller la ceinture.', 'Coudre les pinces devant et dos, coucher vers le milieu.', r.poche === 'oui' && 'Ourler le haut des poches et les plaquer sur le devant.', 'Poser la fermeture au milieu dos, finir la couture dessous.', 'Assembler les côtés endroit contre endroit, surfiler, ouvrir au fer.', 'Monter la ceinture : le croisement de 3 cm dépasse au milieu dos.', 'Essayer, puis faire l’ourlet et poser le bouton.'],
      trace(m, r) {
        const W = m.taille + 10, qH = (m.hanches + r.aisance) / 4, qW = W / 4, L = r.longueur, hh = Math.min(200, L - 80), fl = r.evasement;
        const supp = qH - qW, td = supp > 12 ? Math.min(.6 * supp, 50) : 0, nb = td > 30 ? 2 : td ? 1 : 0;
        const pan = dos => {
          const A = P(0, dos ? 10 : 0); let xB = qW + td, w;
          for (let i = 0; i < 8; i++) { w = quad(A, P(xB * .5, A.y), P(xB, -10)); xB -= long(w) - td - qW; }
          w = quad(A, P(xB * .5, A.y), P(xB, -10));
          const B = w[w.length - 1], Cc = P(qH, hh), l = Math.hypot(fl, L - hh), d = P(fl / l, (L - hh) / l);
          const cote = cub(B, add(B, P((qH - xB) * .5, hh * .35)), add(Cc, d, -hh * .35), Cc).concat([add(Cc, d, L - hh)]);
          const D = cote[cote.length - 1], E = P(0, L), t = d.x > .001 ? (L - D.y) / d.x : 0;
          const lignes = [], lw = long(w);
          for (let k = 0; k < nb; k++) { const c = lw * (nb === 1 ? .5 : [.36, .7][k]), dw = td / nb, m0 = surCourbe(w, c), prof = Math.min((dos ? 130 : 90) - k * 20, hh - 25); lignes.push({ pts: [surCourbe(w, c - dw / 2), P(m0.x, m0.y + prof), surCourbe(w, c + dw / 2)], s: 'pince' }); }
          return { nom: dos ? 'Dos' : 'Devant', pli: !dos, coupe: dos ? '2 fois en miroir' : '1 fois au pli', nb: 1, lignes, crans: [[Cc, P(1, 0)]].concat(dos ? [[P(0, 220), P(-1, 0)]] : []), long: { taille: lw - td, cote: long(cote) },
            segs: [{ t: 'couture', pts: w }, { t: 'couture', pts: cote }, { t: 'ourlet', pts: quad(D, P(D.x - t * d.y, L), E) }, { t: dos ? 'fermeture' : 'pli', pts: [E, A] }] };
        };
        const a = pan(false), b = pan(true), p = [a, b, ceinture(W)];
        const ec = Math.abs(a.long.cote - b.long.cote), T = 2 * (a.long.taille + b.long.taille);
        return { pieces: p, controles: [ok('Côté devant = côté dos', ec < 3, `écart ${ec.toFixed(1).replace('.', ',')} mm`), ok('Taille cousue = ceinture', Math.abs(T - W) < 3, `${cm(T)} pour ${cm(W)}`), ok('Hanches : aisance suffisante', r.aisance >= 20, `tour fini ${cm(qH * 4)}`)] };
      }
    },
    cercle: {
      nom: 'Jupe cercle', mesures: ['taille'], tissu: 'Popeline de coton', niveau: 'Débutant',
      reglages: [R('longueur', 'Longueur', 30, 85, 50), C('ampleur', 'Ampleur', { demi: 'Demi-cercle', entier: 'Cercle entier' }, 'demi')],
      questions: [
        { question: 'Quelle ampleur ?', options: [{ label: 'Souple (demi-cercle)', reglages: { ampleur: 'demi' } }, { label: 'Qui tourne (cercle entier)', reglages: { ampleur: 'entier' } }] },
        { question: 'Où doit tomber l’ourlet ?', options: [{ label: 'Au-dessus du genou', reglages: { longueur: 45 } }, { label: 'Au genou', reglages: { longueur: 57 } }, { label: 'Mi-mollet', reglages: { longueur: 72 } }] }],
      fournitures: () => ['Fermeture invisible 22 cm', 'Entoilage thermocollant pour la ceinture', '1 bouton ou 1 agrafe'],
      gamme: () => ['Faire une piqûre de soutien à 8 mm autour de la taille, sans étirer.', 'Assembler le côté droit, surfiler.', 'Poser la fermeture sur le côté gauche, finir la couture dessous.', 'Thermocoller puis monter la ceinture.', 'Laisser pendre la jupe 24 h : le biais s’allonge.', 'Égaliser le bas et faire un ourlet étroit.'],
      trace(m, r) {
        const W = m.taille + 10, plein = r.ampleur === 'entier', a = plein ? Math.PI / 2 : Math.PI / 4, ra = W / 4 / a, Rr = ra + r.longueur;
        const t = arc(ra, 0, a), b = arc(Rr, a, 0, 90);
        const p = { nom: 'Jupe', pli: true, coupe: '2 fois au pli', nb: 2, segs: [{ t: 'couture', pts: t }, { t: 'fermeture', pts: [t[t.length - 1], b[0]] }, { t: 'petit', pts: b }, { t: 'pli', pts: [b[b.length - 1], t[0]] }], lignes: [], crans: [[add(t[t.length - 1], P(Math.sin(a), Math.cos(a)), 220), P(Math.cos(a), -Math.sin(a))]] };
        return { pieces: [p, ceinture(W)], controles: [ok('Taille cousue = ceinture', Math.abs(4 * long(t) - W) < 3, `${cm(4 * long(t))} pour ${cm(W)}`), ok('Ampleur en bas', true, `${cm(4 * long(b))} de tour`)] };
      }
    },
    kimono: {
      nom: 'Haut ou robe kimono', mesures: ['poitrine', 'hanches'], tissu: 'Viscose fluide', niveau: 'Débutant',
      reglages: [R('longueur', 'Longueur depuis l’épaule', 42, 125, 60), R('evasement', 'Évasement par côté', 0, 16, 0), R('manche', 'Longueur sous le bras', 4, 28, 7), R('aisance', 'Aisance à la poitrine', 8, 30, 14), C('encolure', 'Encolure', { ronde: 'Ronde', v: 'En V', bateau: 'Bateau' }, 'ronde')],
      questions: [
        { question: 'Quelle encolure ?', options: [{ label: 'Ronde', reglages: { encolure: 'ronde' } }, { label: 'En V', reglages: { encolure: 'v' } }, { label: 'Bateau', reglages: { encolure: 'bateau' } }] },
        { question: 'Quelles manches ?', options: [{ label: 'Très courtes', reglages: { manche: 4 } }, { label: 'Courtes', reglages: { manche: 9 } }, { label: 'Au coude', reglages: { manche: 22 } }] },
        { question: 'Quelle coupe ?', options: [{ label: 'Près du corps', reglages: { aisance: 9 } }, { label: 'Décontractée', reglages: { aisance: 14 } }, { label: 'Très ample', reglages: { aisance: 24 } }] }],
      fournitures: (r, o) => [`Biais replié : ${Math.ceil((o.encolure + 40) / 100) * 10} cm`],
      gamme: () => ['Faire une piqûre de soutien sur les encolures.', 'Assembler les épaules et le dessus des manches.', 'Poser le biais à l’encolure, rabattre, surpiquer.', 'Assembler dessous de manche et côté en une seule couture.', 'Cranter l’arrondi sous le bras sans couper la couture.', 'Faire les ourlets des manches et du bas.'],
      trace(m, r) {
        const qB = (m.poitrine + r.aisance) / 4, mini = (qB - 88) * Math.tan(17 * Math.PI / 180) + (m.poitrine * .125 + 60) / Math.cos(17 * Math.PI / 180) + 130, L = r.longueur = Math.max(r.longueur, mini), yH = 610, long2 = L > yH + 40, qH = L > 550 ? Math.max(qB, (m.hanches + r.aisance * .6) / 4) : qB, qO = qH + r.evasement;
        const th = 17 * Math.PI / 180, d = P(Math.cos(th), Math.sin(th)), n = P(-d.y, d.x), ouv = m.poitrine * .125 + 60;
        let [nw, pd] = { ronde: [92, 105], v: [88, 190], bateau: [135, 65] }[r.encolure], pb = 25, dv, ds; const tete = m.poitrine < 700 ? 560 : 600;
        const col = (p, v) => v ? cub(P(0, p), P(nw * .3, p * .66), P(nw * .8, p * .25), P(nw, 0)) : cub(P(0, p), P(nw * .6, p), P(nw * .96, p * .6), P(nw, 0));
        for (let i = 0; i < 60; i++) { dv = col(pd, r.encolure === 'v'); ds = col(pb); if (2 * (long(dv) + long(ds)) >= tete) break; nw += 1.5; pd += 2; }
        const tx = qB + r.manche + ouv * d.y, T = P(tx, (tx - nw) * Math.tan(th)), U = add(T, n, ouv), X = P(qB, U.y - (U.x - qB) * Math.tan(th));
        const V = r.manche > 45 ? add(X, d, 45) : U, bas = Math.min(X.y + 60, L - 60);
        const A0 = long2 ? P(qH, yH) : P(qB, bas), lb = L - A0.y, ld = Math.hypot(qO - A0.x, lb), dd = P((qO - A0.x) / ld, lb / ld), D = add(A0, dd, lb), tt = dd.x > .001 ? (L - D.y) / dd.x : 0;
        const cote = [U].concat(quad(V, X, P(qB, bas)), long2 ? cub(P(qB, bas), P(qB, bas + (yH - bas) * .4), add(A0, dd, -(yH - bas) * .35), A0).slice(1) : [], [D]);
        const ourl = tt ? quad(D, P(D.x - tt * dd.y, L), P(0, L)) : [D, P(0, L)];
        const pc = (nom, c) => ({ nom, pli: true, coupe: '1 fois au pli', nb: 1, lignes: [], crans: [[P(qB, bas), P(1, 0)]], segs: [{ t: 'couture', pts: c }, { t: 'couture', pts: [P(nw, 0), T] }, { t: 'petit', pts: [T, U] }, { t: 'couture', pts: cote }, { t: 'ourlet', pts: ourl }, { t: 'pli', pts: [P(0, L), c[0]] }] });
        const enc = 2 * (long(dv) + long(ds));
        return { pieces: [pc('Devant', dv), pc('Dos', ds)], encolure: enc, controles: [ok('La tête passe sans ouverture', enc >= tete - 1, `encolure ${cm(enc)}`), ok('Poitrine : aisance suffisante', r.aisance >= 80, `tour fini ${cm(qB * 4)}`), ok('Hanches : aisance suffisante', L <= 550 || qH * 4 >= m.hanches + 40, L <= 550 ? 'arrive au-dessus des hanches' : `tour fini ${cm(qH * 4)}`), ok('Ouverture de manche', true, `${cm(ouv * 2)} de tour`)] };
      }
    },
    tablier: {
      nom: 'Tablier', mesures: ['hanches'], tissu: 'Toile de coton', niveau: 'Débutant',
      reglages: [R('longueur', 'Longueur', 60, 100, 82), R('bavette', 'Largeur de bavette', 20, 34, 27), C('poche', 'Poche kangourou', { oui: 'Avec', non: 'Sans' }, 'oui')],
      questions: [
        { question: 'Quelle longueur ?', options: [{ label: 'Mi-cuisse', reglages: { longueur: 72 } }, { label: 'Genou', reglages: { longueur: 84 } }, { label: 'Longue', reglages: { longueur: 96 } }] },
        { question: 'Une poche devant ?', options: [{ label: 'Oui', reglages: { poche: 'oui' } }, { label: 'Non', reglages: { poche: 'non' } }] }],
      fournitures: () => ['Biais replié : 90 cm pour les deux emmanchures'],
      gamme: r => ['Plier les liens et la bride en quatre, surpiquer.', r.poche === 'oui' && 'Ourler le haut de la poche, la plaquer, piquer un milieu.', 'Border les emmanchures de biais.', 'Ourler les côtés puis le bas.', 'Ourler la bavette en prenant la bride dans la couture.', 'Fixer les liens par un carré surpiqué.'],
      trace(m, r) {
        const b = r.bavette / 2, w = Math.min(Math.max(m.hanches / 4 + 45, 220), 340, ), y = Math.min(270, r.longueur * .34), L = r.longueur;
        const em = cub(P(b, 0), P(b + 8, y * .6), P(b + (w - b) * .45, y), P(w, y)), p = [
          { nom: 'Tablier', pli: true, coupe: '1 fois au pli', nb: 1, lignes: [], crans: [[P(w, y + 25), P(1, 0)]], segs: [{ t: 'ourlet', pts: [P(0, 0), P(b, 0)] }, { t: 'couture', pts: em }, { t: 'petit', pts: [P(w, y), P(w, L)] }, { t: 'ourlet', pts: [P(w, L), P(0, L)] }, { t: 'pli', pts: [P(0, L), P(0, 0)] }] },
          { nom: 'Lien', coupe: '2 fois', nb: 1, segs: rect(60, 850), lignes: [{ pts: [P(30, 0), P(30, 850)], s: 'pliure' }], crans: [] },
          { nom: 'Bride de cou', coupe: '1 fois', nb: 1, segs: rect(60, 580), lignes: [{ pts: [P(30, 0), P(30, 580)], s: 'pliure' }], crans: [] }];
        if (r.poche === 'oui') p.push({ nom: 'Poche', coupe: '1 fois', nb: 1, segs: rect(Math.min(320, w * 1.2), 190, { haut: 'petit' }), lignes: [], crans: [] });
        return { pieces: p, y, w, controles: [ok('Le tablier couvre le devant', w * 2 >= m.hanches * .45, `largeur ${cm(w * 2)}`), ok('Emmanchure à border', true, `${cm(long(em))} par côté`)] };
      }
    },
    sac: {
      nom: 'Sac cabas', mesures: [], tissu: 'Toile épaisse', niveau: 'Débutant',
      reglages: [R('largeur', 'Largeur', 25, 55, 38), R('hauteur', 'Hauteur', 25, 55, 40), R('soufflet', 'Soufflet', 0, 20, 10), R('anse', 'Longueur des anses', 30, 80, 62)],
      questions: [
        { question: 'Pour quel usage ?', options: [{ label: 'Courses', reglages: { largeur: 42, hauteur: 40, soufflet: 16 } }, { label: 'Ordinateur, cahiers', reglages: { largeur: 40, hauteur: 34, soufflet: 8 } }, { label: 'Livre et clés', reglages: { largeur: 30, hauteur: 34, soufflet: 0 } }] },
        { question: 'Comment sera-t-il porté ?', options: [{ label: 'À la main', reglages: { anse: 40 } }, { label: 'À l’épaule', reglages: { anse: 65 } }] }],
      fournitures: () => ['Fil renforcé', 'Sangle au mètre si les anses ne sont pas en tissu'],
      gamme: r => ['Plier les anses en quatre, surpiquer les deux bords.', 'Assembler les côtés et le fond, surfiler.', r.soufflet > 0 && 'Aplatir chaque angle et piquer le soufflet.', 'Replier le haut et piquer l’ourlet.', 'Fixer les anses par un carré en croix.'],
      trace(m, r) {
        const w = (r.largeur + r.soufflet) / 2, h = r.hauteur + r.soufflet / 2, g = r.soufflet / 2;
        const s = [{ t: 'ourlet', pts: [P(0, 0), P(w, 0)] }, { t: 'couture', pts: [P(w, 0), P(w, h - g)] }, { t: 'couture', pts: [P(w, h - g), P(w - g, h - g), P(w - g, h)] }, { t: 'couture', pts: [P(w - g, h), P(0, h)] }, { t: 'pli', pts: [P(0, h), P(0, 0)] }];
        return { pieces: [{ nom: 'Corps du sac', pli: true, coupe: '2 fois au pli', nb: 2, segs: s, lignes: [], crans: [[P(r.largeur * .25, 0), P(0, -1)]] }, { nom: 'Anse', coupe: '2 fois', nb: 1, segs: rect(80, r.anse), lignes: [20, 40, 60].map(x => ({ pts: [P(x, 0), P(x, r.anse)], s: 'pliure' })), crans: [] }],
          controles: [ok('Contenance', true, `environ ${Math.round(r.largeur * r.hauteur * Math.max(r.soufflet, 20) / 1e6)} litres`), ok('Anses assez longues', r.anse >= 300, cm(r.anse))] };
      }
    },
    pantalon: {
      nom: 'Pantalon élastiqué', mesures: ['taille', 'hanches'], tissu: 'Viscose épaisse', niveau: 'Débutant',
      reglages: [R('longueur', 'Longueur d’entrejambe', 6, 88, 74), R('bas', 'Tour du bas de jambe', 20, 130, 48), R('aisance', 'Aisance aux hanches', -12, 24, 11), R('fourche', 'Fourche abaissée', 0, 35, 0), C('montage', 'Taille', { elastique: 'Élastique', ceinture: 'Ceinture et pinces' }, 'elastique'), C('hauteur', 'Hauteur de taille', { haute: 'Haute', normale: 'Normale', basse: 'Basse' }, 'normale')],
      questions: [
        { question: 'Quelle longueur ?', options: [{ label: 'Short', reglages: { longueur: 12, bas: 64 } }, { label: 'Genou', reglages: { longueur: 30, bas: 56 } }, { label: 'Cheville', reglages: { longueur: 74 } }] },
        { question: 'Quelle largeur de jambe ?', options: [{ label: 'Resserrée', reglages: { bas: 36 } }, { label: 'Droite', reglages: { bas: 48 } }, { label: 'Très large', reglages: { bas: 70 } }] }],
      fournitures: (r, o) => r.montage === 'ceinture' ? ['Fermeture invisible 20 cm, sur le côté', 'Entoilage pour la ceinture', '1 bouton ou 1 agrafe'] : [`Élastique de 3 cm : ${Math.round(o.elastique / 10)} cm`],
      gamme: r => [r.montage === 'ceinture' && 'Coudre les pinces.', 'Assembler les côtés, devant contre dos.', 'Assembler les entrejambes.', 'Glisser une jambe dans l’autre, piquer la fourche en une fois, deux passages.', ...(r.montage === 'ceinture' ? ['Poser la fermeture sur le côté gauche.', 'Entoiler et monter la ceinture, rabattre l’intérieur.'] : ['Replier la coulisse de taille, piquer en laissant 5 cm ouverts.', 'Passer l’élastique, essayer, fermer.']), 'Faire les ourlets.'],
      trace(m, r) {
        const cei = r.montage === 'ceinture'; if (cei) r.aisance = Math.max(20, r.aisance > 80 ? r.aisance - 50 : r.aisance); const bx = { haute: -25, normale: 0, basse: 45 }[r.hauteur], Tt = m.taille + 10 + Math.max(0, bx) * .9, H = m.hanches, q = (H + r.aisance) / 4, CD = H / 4 + 30 + (r.fourche = Math.min(r.fourche, Math.max(0, r.longueur - 180))), L = r.longueur = r.longueur - r.fourche, T = CD + L, cu = (H + r.aisance) / 2 + H * .1875, bas = Math.max(Math.min(r.bas, cu * (1.02 + L / 900)), cu * (1 - L / (r.aisance < 60 && !cei ? 1050 : 1500)));
        const jambe = (dos, d, ys) => {
          const w = q + (dos ? 10 : -10), e = H * (dos ? .125 : .0625), k = dos ? 110 : e * 1.5, A = dos ? P(35 - bx * .3, bx - 30) : P(cei ? 6 : 0, bx), sup = cei ? w - A.x - Tt / 4 : 0, pi = sup > 14 ? Math.min(dos ? 46 : 28, sup * (dos ? .62 : .5)) : 0, B = P(w - (sup - pi), ys + bx), h = bas / 2 + (dos ? 10 : -10), xc = (w - H * (dos ? .1 : .0625)) / 2;
          const Ho = P(xc + h / 2, T), Hi = P(xc - h / 2, T), Ce = P(-e, CD + d), kx = dos ? 35 * k / (CD + 30) : 0, K = P(kx, CD - k);
          return { A, B, K, pi, cote: cub(B, P(w + 2, CD * (cei ? .38 : .6)), P(Ho.x + (w - Ho.x) * .4, CD + L * .3), Ho), bas: [Ho, Hi], entre: cub(Hi, P(Hi.x, T - L * .45), P(Ce.x + (Hi.x - Ce.x) * .4, Ce.y + (T - Ce.y) * .3), Ce), fourche: cub(Ce, P(-e * .4, CD + d), P(kx * .3, CD - k * .35), K).concat([A]) };
        };
        const zero = (f, a, b) => { for (let i = 0; i < 40; i++) { const c = (a + b) / 2; if (f(a) * f(c) <= 0) b = c; else a = c; } return (a + b) / 2; };
        const a = jambe(false, 0, 0), d = zero(x => long(jambe(true, x, 0).entre) - long(a.entre), -20, Math.min(45, L * .6)), y = zero(x => long(jambe(true, d, x).cote) - long(a.cote), -40, 40), b = jambe(true, d, y);
        const pc = (nom, j) => ({ nom, coupe: '2 fois en miroir', nb: 1, lignes: Array.from({ length: j.pi > 30 ? 2 : j.pi ? 1 : 0 }, (_, i, z) => { const n = j.pi > 30 ? 2 : 1, x = n === 1 ? .5 : [.36, .68][i], l = dist(j.A, j.B), u = P((j.B.x - j.A.x) / l, (j.B.y - j.A.y) / l), c0 = add(j.A, u, l * x), d = j.pi / n / 2; return { pts: [add(c0, u, -d), P(c0.x, c0.y + (nom === 'Jambe dos' ? 125 : 95) - i * 20), add(c0, u, d)], s: 'pince' }; }), crans: [[surCourbe(j.cote, 200), P(1, 0)]], segs: [{ t: cei ? 'couture' : 'coulisse', pts: [j.A, j.B] }, { t: 'couture', pts: j.cote }, { t: 'ourlet', pts: j.bas }, { t: 'couture', pts: j.entre }, { t: 'couture', pts: j.fourche }] });
        const p = [pc('Jambe devant', a), pc('Jambe dos', b)]; if (cei) p.push(ceinture(2 * (dist(a.A, a.B) - a.pi + dist(b.A, b.B) - b.pi)));
        const ouv = 2 * (dist(a.A, a.B) + dist(b.A, b.B)), e1 = Math.abs(long(a.cote) - long(b.cote)), e2 = Math.abs(long(a.entre) - long(b.entre));
        return { pieces: p, elastique: m.taille * .92 + 30, cote: Math.round(T / 10), dessin: { cei, bx, q: q - 10, CD, T, Ho: a.bas[0].x, Hi: a.bas[1].x }, controles: [ok('Côté devant = côté dos', e1 < 3, `écart ${e1.toFixed(1).replace('.', ',')} mm`), ok('Entrejambe devant = dos', e2 < 3, `écart ${e2.toFixed(1).replace('.', ',')} mm`), cei ? ok('Taille cousue', Math.abs(ouv - 2 * (a.pi + b.pi) - Tt) < 24, `${cm(ouv - 2 * (a.pi + b.pi))} pour ${cm(m.taille)} de taille`) : r.aisance < 60 ? ok('Coupe près du corps : maille extensible obligatoire', true, `tour à plat ${cm(ouv)}`) : ok('S’enfile sans ouverture', ouv >= H, `${cm(ouv)} pour ${cm(H)} de hanches`), ok('Tour de cuisse suffisant', cu >= H * (r.aisance < 20 ? .5 : .58), cm(cu)), ok('Tour du bas de jambe', true, cm(bas) + (bas > r.bas + 1 ? ', élargi pour suivre la cuisse' : bas < r.bas - 1 ? ', resserré pour cette longueur' : ''))] };
      }
    },
    cape: {
      nom: 'Cape', mesures: [], tissu: 'Lainage', niveau: 'Débutant',
      reglages: [R('longueur', 'Longueur', 25, 115, 50), C('ampleur', 'Ampleur', { demi: 'Demi-cercle', entier: 'Cercle entier' }, 'demi'), R('cou', 'Tour d’encolure', 36, 66, 44)],
      questions: [{ question: 'Quelle longueur ?', options: [{ label: 'Épaules', reglages: { longueur: 32 } }, { label: 'Hanches', reglages: { longueur: 60 } }, { label: 'Mollets', reglages: { longueur: 105 } }] }, { question: 'Quelle ampleur ?', options: [{ label: 'Demi-cercle', reglages: { ampleur: 'demi' } }, { label: 'Cercle entier', reglages: { ampleur: 'entier' } }] }],
      fournitures: r => [`Biais replié : ${Math.ceil((r.cou + 400) / 100) * 10} cm, pour l’encolure et les liens`],
      gamme: r => [r.ampleur === 'entier' && 'Assembler les deux demi-cercles sur un côté, l’autre reste ouvert devant.', 'Faire une piqûre de soutien à l’encolure.', 'Laisser pendre 24 h, puis égaliser le bas.', 'Ourler les bords d’ouverture et le bas.', 'Border l’encolure de biais en laissant dépasser les liens.'],
      trace(m, r) {
        const plein = r.ampleur === 'entier', ra = r.cou / Math.PI / (plein ? 2 : 1), Rr = ra + r.longueur, a = Math.PI / 2, t = arc(ra, 0, a), b = arc(Rr, a, 0, 90);
        return { pieces: [{ nom: 'Cape', pli: true, coupe: plein ? '2 fois au pli' : '1 fois au pli', nb: plein ? 2 : 1, lignes: [], crans: [], segs: [{ t: 'couture', pts: t }, { t: 'petit', pts: [t[t.length - 1], b[0]] }, { t: 'petit', pts: b }, { t: 'pli', pts: [b[b.length - 1], t[0]] }] }], controles: [ok('Tour d’encolure', true, cm(long(t) * (plein ? 4 : 2))), ok('Largeur en bas', true, cm(long(b) * (plein ? 4 : 2)))] };
      }
    },
    plat: {
      nom: 'Pièce plate', mesures: [], tissu: 'Popeline de coton', niveau: 'Débutant',
      reglages: [C('genre', 'Genre', { ourle: 'Simple, ourlé', double: 'Doublé', coussin: 'Housse', pochette: 'Pochette zippée' }, 'ourle'), R('largeur', 'Largeur', 10, 200, 45), R('hauteur', 'Hauteur', 8, 240, 45)],
      questions: [{ question: 'Que voulez-vous coudre ?', options: [{ label: 'Foulard', reglages: { genre: 'ourle', largeur: 90, hauteur: 90 } }, { label: 'Coussin', reglages: { genre: 'coussin', largeur: 40, hauteur: 40 } }, { label: 'Pochette', reglages: { genre: 'pochette', largeur: 24, hauteur: 16 } }] }],
      fournitures: r => r.genre === 'pochette' ? [`Fermeture à glissière : ${Math.round(r.largeur / 10)} cm`, 'Tissu de doublure, même métrage'] : r.genre === 'coussin' ? [`Coussin de ${Math.round(r.largeur / 10)} × ${Math.round(r.hauteur / 10)} cm`] : r.genre === 'double' ? ['Tissu pour l’envers, même métrage'] : [],
      gamme: r => ['Forme simple : elle peut se tracer directement sur le tissu, sans imprimer.', ...({ ourle: ['Replier 1 cm puis 1 cm sur les quatre bords, coins en onglet.', 'Surpiquer au bord du pli.'], double: ['Assembler endroit contre endroit en laissant 10 cm ouverts.', 'Dégarnir les angles, retourner, repasser.', 'Surpiquer tout le tour.'], coussin: ['Ourler un grand bord de chaque dos.', 'Superposer les deux dos sur le devant, endroit contre endroit.', 'Piquer le tour, dégarnir les angles, retourner.'], pochette: ['Poser la fermeture entre tissu et doublure, des deux côtés.', 'Ouvrir la fermeture à moitié.', 'Piquer le tour en laissant une ouverture dans la doublure.', 'Retourner, fermer la doublure.'] }[r.genre])],
      trace(m, r) {
        const w = r.largeur / 2, h = r.hauteur, g = r.genre, pl = (nom, coupe, nb, hh, t) => ({ nom, pli: true, coupe, nb, lignes: [], crans: [], segs: rect(w, hh, { ...t, gauche: 'pli' }) });
        const p = g === 'ourle' ? [pl('Pièce', '1 fois au pli', 1, h, { haut: 'petit', droite: 'petit', bas: 'petit' })] : g === 'double' ? [pl('Pièce', '1 fois au pli, 1 fois en doublure', 1, h, {})] : g === 'coussin' ? [pl('Devant', '1 fois au pli', 1, h, {}), pl('Dos', '2 fois au pli', 2, h * .5 + Math.min(80, h * .2), { haut: 'petit' })] : [pl('Pochette', '2 fois au pli, 2 fois en doublure', 2, h, {})];
        return { pieces: p, controles: [ok('Dimensions finies', true, `${cm(r.largeur)} × ${cm(h)}`)] };
      }
    }
  };

  /* Un genre (bob, chouchou, sac à dos) apporte ses propres tailles : { largeur: [min, max, défaut] }. */
  const borne = (id, brut = {}) => Object.fromEntries(MODELES[id].reglages.map(d0 => {
    const G = MODELES[id].genres, g = G && G[G[brut.genre] ? brut.genre : MODELES[id].reglages[0].def][d0.id], d = g ? { ...d0, min: g[0], max: g[1], def: g[2] } : d0; let v = brut[d.id]; if (d.choix) return [d.id, d.choix[v] ? v : d.def];
    v = Number(v); return [d.id, Number.isFinite(v) && brut[d.id] !== '' && brut[d.id] != null ? Math.min(d.max, Math.max(d.min, Math.round(v / d.pas) * d.pas)) : d.def];
  }));

  /* Noms des bords, dans l'ordre du tracé, et identité des pièces : les techniques s'en servent. */
  const BORDS = { trapeze: ['taille', 'cote', 'bas', 'milieu'], cercle: ['taille', 'cote', 'bas', 'milieu'], kimono: ['encolure', 'epaule', 'bas_manche', 'cote', 'bas', 'milieu'], pantalon: ['taille', 'cote', 'bas', 'entrejambe', 'fourche'], cape: ['encolure', 'ouverture', 'bas', 'milieu'], tablier: ['haut', 'emmanchure', 'cote', 'bas', 'milieu'], sac: ['haut', 'cote', 'angle', 'fond', 'milieu'], plat: ['haut', 'cote', 'bas', 'milieu'] };
  const IDS = { trapeze: ['devant', 'dos', 'ceinture'], cercle: ['devant', 'ceinture'], kimono: ['devant', 'dos'], pantalon: ['devant', 'dos'] };
  const ech = (pts, y) => { for (let i = 1; i < pts.length; i++) if (pts[i].y >= y) { const a = pts[i - 1], b = pts[i], k = (y - a.y) / (b.y - a.y || 1); return a.x + (b.x - a.x) * Math.max(0, Math.min(1, k)); } return pts[pts.length - 1].x; };
  /* Passage entre la pièce à plat et le vêtement dessiné. Identique sauf pour les formes en arc et le pantalon. */
  function repere(o, modele, r, m) {
    let g = {}, vc = q => q, vp = q => q; const L = r.longueur;
    if (modele === 'cercle' || modele === 'cape') {
      const pl = r.ampleur === 'entier', cape = modele === 'cape', ra = cape ? r.cou / Math.PI / (pl ? 2 : 1) : (m.taille + 10) / 4 / (pl ? Math.PI / 2 : Math.PI / 4), a = cape || pl ? Math.PI / 2 : Math.PI / 4, w = cape ? 62 : m.taille / 3.6, W = cape ? Math.max(210, 120 + L * (pl ? .72 : .42)) : w + L * (pl ? .62 : .34), f = cape ? .06 : .1;
      const x1 = Math.min(205, W * .95), y1 = Math.min(150, L * .4), b = cape ? cub(P(w, 0), P(w + 70, 22), P(Math.min(190, W * .9), 50), P(x1, y1)).concat(quad(P(x1, y1), P(W * .96, L * .6), P(W, L * .94)).slice(1)) : cub(P(w, 0), P(w * 1.25, L * .2), P(W * .85, L * .5), P(W, L * .9));
      g = { ra, a, w, W, L, bord: b }; vc = q => { const d = Math.hypot(q.x, q.y) - ra, u = Math.atan2(q.x, q.y) / a, y = d * (1 - f * u * u); return P(u * ech(b, Math.max(0, y)), y); }; vp = q => { const u = Math.max(-1, Math.min(1, q.x / (ech(b, Math.max(0, q.y)) || 1))), d = q.y / (1 - f * u * u); return P(Math.sin(u * a) * (ra + d), Math.cos(u * a) * (ra + d)); };
    } else if (modele === 'pantalon') {
      const q0 = o.dessin.q, w = Math.min(q0, m.taille / 3.7), k = y => y < 0 ? w / q0 : y < 215 ? w / q0 + (1 - w / q0) * Math.sin(y / 215 * Math.PI / 2) : 1; g = { w }; vc = q => P(Math.max(q.x * k(q.y), q.y < o.dessin.CD + 12 ? 0 : Math.min(14, (q.y - o.dessin.CD - 12) * .28)), q.y); vp = q => P(q.x / k(q.y), q.y);
    }
    if (modele === 'sac') vc = q => P(Math.max(-r.largeur / 2, Math.min(r.largeur / 2, q.x)), Math.min(r.hauteur, q.y));
    if (MODELES[modele].repere) { const x = MODELES[modele].repere(o, r, m); g = x.g || {}; vc = x.vc || vc; vp = x.vp || vp; }
    o.geo = g; o.versCroquis = vc; o.versPiece = vp;
  }
  const copie = p => ({ ...p, segs: p.segs.map(s => ({ ...s, pts: [...s.pts] })), lignes: p.lignes.map(l => ({ ...l })), crans: [...p.crans] });

  /* entrée en cm, sortie en mm */
  function calcule({ modele, reglages, mesures, marge = 1, ourlet = 3, laize = 140, techniques = [], traits = {} }) {
    const M = MODELES[modele], r0 = borne(modele, reglages), r = Object.fromEntries(M.reglages.map(d => [d.id, d.choix ? r0[d.id] : r0[d.id] * 10]));
    const m = Object.fromEntries(Object.entries(mesures).map(([k, v]) => [k, v * 10])), TK = typeof Techniques === 'undefined' ? null : Techniques, liste = TK ? TK.valide(modele, techniques, traits) : [], jeu = liste.map(t => ({ ...t }));
    [...jeu].sort((a, b) => (TK.T[b.type].tot ? 1 : 0) - (TK.T[a.type].tot ? 1 : 0)).forEach(t => TK.T[t.type].avant?.(r, t, modele, m, traits));
    const o = M.trace(m, r); Object.assign(o, { techJupe: !!r.techJupe, deco: [], notes: [], details: [], infos: [], echecs: [] }); repere(o, modele, r, m);
    o.pieces.forEach((p, i) => { p.id = (M.ids || IDS[modele] || ['devant'])[i]; const bo = p.id === 'manche' ? M.bordsManche : p.id === 'devant' || p.id === 'dos' ? M.bords || BORDS[modele] : null; if (bo) p.segs.forEach((s, k) => s.n = bo[k] || 'bord'); });
    const c = TK && TK.contexte(o, r, m, modele, traits), phase = f => jeu.forEach((t, i) => { const d = TK.T[t.type]; if (d[f]) { c.nom = d.nom; c.rang = i; d[f](c, t); } });
    phase('silhouette'); o.formes = o.pieces.filter(p => p.id === 'devant' || p.id === 'dos').map(copie); if (c) { phase('doubler'); phase('interieur'); phase('ajout'); phase('asym'); }
    verifie(o, modele, m);
    const v = { couture: marge * 10, ourlet: ourlet * 10, petit: 20, fermeture: 15, coulisse: 45, fente: 30, bord: 10, pli: 0 };
    o.pieces.forEach(p => {
      const cp = p.pli ? auPli(marges(p.segs, v)) : marges(p.segs, v), b = boite(cp), mv = q => P(q.x - b.x, q.y - b.y);
      p.segs = p.segs.map(s => ({ t: s.t, n: s.n, pts: s.pts.map(mv) })); p.dep = { x: b.x, y: b.y }; p.coupeLigne = cp.map(mv); p.couture = p.segs.flatMap(s => s.pts.slice(0, -1));
      p.lignes = p.lignes.map(l => ({ ...l, pts: l.pts.map(mv) })); p.crans = p.crans.map(([q, n]) => [mv(q), add(mv(q), n, 8)]);
      if (p.tissu) p.coupe += p.tissu === 'doublure' ? ', en doublure' : ', en tissu contraste';
      if (croisee(p.coupeLigne)) o.controles.push(ok(`Angle très fermé sur « ${p.nom} »`, false, 'redessiner la marge à la règle à cet endroit'));
      p.w = b.w; p.h = b.h; p.c = centre(p.coupeLigne); if (!dedans(p.c, p.coupeLigne)) { const q = p.coupeLigne.map(a => P((a.x + p.c.x) / 2, (a.y + p.c.y) / 2)).find(a => dedans(a, p.coupeLigne)); if (q) p.c = q; } p.etroit = b.w < 130;
      p.fil = p.etroit ? [P(b.w * .22, b.h * .3), P(b.w * .22, b.h * .7)] : [P(p.c.x + Math.min(70, b.w * .22), p.c.y - Math.min(130, b.h * .2)), P(p.c.x + Math.min(70, b.w * .22), p.c.y + Math.min(130, b.h * .2))];
    });
    const prin = o.pieces.filter(p => !p.tissu && !p.plat), plats = o.pieces.filter(p => !p.tissu && p.plat); o.plan = planCoupe(prin, laize * 10); if (plats.length) { const q = placer(plats.map(p => ({ ...p, nb: 1 })), laize * 20, false); o.planPlat = q; o.plan = { ...o.plan, ok: o.plan.ok && q.ok, metrage: o.plan.metrage + q.metrage }; }
    o.controles.push(ok(`Tient dans une laize de ${laize} cm`, o.plan.ok, o.plan.ok ? `${(o.plan.metrage / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} m de tissu` : 'pièce trop large, choisir plus large ou ajouter une couture'));
    o.reglages = r0; o.modele = modele; o.nom = M.nom; o.techniques = liste.filter((_, i) => !o.echecs.includes(i));
    o.fournitures = [...M.fournitures(r, o).filter(f => !(o.sansZip && /Fermeture/.test(f))), ...['doublure', 'contraste'].flatMap(t => { const L = o.pieces.filter(p => p.tissu === t); return L.length ? [`${t === 'doublure' ? 'Doublure' : 'Tissu contraste'} : ${(planCoupe(L, laize * 10).metrage / 100).toLocaleString('fr-FR')} m en ${laize} cm`] : []; }), ...(c?._f || [])];
    const g = M.gamme(r).filter(Boolean).filter(x => !(o.sansZip && /fermeture/i.test(x))); o.gamme = [...new Set(c ? [...c._av, ...g.slice(0, -1), ...c._ap, ...g.slice(-1)] : g)];
    if (M.vue) { const v = M.vue(o, r, m, 'devant'); if (v) o.vues = { devant: v, dos: M.vue(o, r, m, 'dos') }; }
    return o;
  }
  /* Après les techniques : les bords qui se cousent ensemble ont-ils encore la même longueur ? */
  function verifie(o, modele, m) {
    const T = (id, n) => o.pieces.filter(p => p.id === id && !p.tissu || p.id === id && p.tissu === 'contraste').reduce((s, p) => s + (p.plat ? .5 : 1) * p.segs.filter(x => x.n === n).reduce((a, x) => a + long(x.pts), 0) + (n === 'cote' ? (p.comp || 0) * (p.moitie || 1) : 0), 0);
    if (!o.pieces.some(p => p.id === 'dos')) return;
    [['cote', 'Côté devant = côté dos'], ['epaule', 'Épaule devant = dos'], ['entrejambe', 'Entrejambe devant = dos']].forEach(([n, nom]) => { const a = T('devant', n), b = T('dos', n); if (!a && !b) return; const e = Math.abs(a - b), k = o.controles.find(c => c.nom === nom), d = { nom, ok: e < 4, detail: e < 4 ? `écart ${e.toFixed(1).replace('.', ',')} mm` : `${cm(a)} contre ${cm(b)} : reporter le même changement sur l’autre pièce` }; if (k) Object.assign(k, d); else if (n !== 'epaule' || ['kimono', 'corsage'].includes(modele)) o.controles.push(d); });
    if (['kimono', 'corsage'].includes(modele)) { const e = 2 * (T('devant', 'encolure') + T('dos', 'encolure')), t = o.tete ?? (m.poitrine < 700 ? 560 : 600), k = o.controles.find(c => /tête/.test(c.nom)), ouvert = o.ouverte || o.pieces.some(p => p.id === 'devant' && p.segs.some(s => s.n === 'parementure' || s.t === 'fermeture')); o.encolure = e; if (k) Object.assign(k, { ok: ouvert || e >= t - 2, detail: ouvert ? 'avec une ouverture' : `encolure ${cm(e)}` }); }
  }

  /* Tissu plié en deux dans la longueur : le pli est à gauche. */
  function planCoupe(pieces, laize) {
    const A = placer(pieces, laize, false), B = placer(pieces, laize, true);
    return B && B.ok && (!A.ok || B.h < A.h) ? B : A;
  }
  /* bords : deux plis, un de chaque côté, quand deux pièces au pli tiennent côte à côte. */
  function placer(pieces, laize, bords) {
    const F = laize / 2, g = 10, pos = [], libre = []; let y = 0, bon = true;
    const liste = pieces.flatMap(p => Array(p.nb).fill(p)).sort((a, b) => b.h - a.h);
    const plis = liste.filter(p => p.pli); let paires = 0;
    if (bords) { while (plis.length > 1 && plis[0].w + plis[1].w + g <= F) { const [p, q] = plis.splice(0, 2); pos.push({ p, x: 0, y }, { p: q, x: F - q.w, y, mir: true }); y += Math.max(p.h, q.h) + g; paires++; } if (!paires) return null; }
    const yd = y;
    plis.forEach(p => { if (p.w > F) bon = false; pos.push({ p, x: 0, y }); libre.push({ x: p.w + g, y, w: F - p.w - g, h: p.h }); y += p.h + g; });
    liste.filter(p => !p.pli).forEach(p => {
      if (p.w > F) bon = false;
      let l = libre.find(l => p.w <= l.w && p.h <= l.h);
      if (!l) { l = { x: 0, y, w: F, h: p.h }; libre.push(l); y += p.h + g; }
      pos.push({ p, x: l.x, y: l.y });
      libre.push({ x: l.x, y: l.y + p.h + g, w: p.w, h: l.h - p.h - g }); l.x += p.w + g; l.w -= p.w + g;
    });
    return { pos, w: F, h: y, yd, bords: paires > 0, ok: bon, metrage: Math.ceil(y * 1.05 / 100) * 10 };
  }

  /* Feuille d'impression : pièces rangées, puis découpées en A4. */
  const PAS = { x: 180, y: 267 };
  function range(pieces, W) {
    const g = 14; let x = 0, y = 0, hl = 0, w = 0; const pos = [];
    [...pieces].sort((a, b) => b.h - a.h).forEach(p => { if (x && x + p.w > W) { x = 0; y += hl + g; hl = 0; } pos.push({ p, x: x + 2, y: y + 2 }); x += p.w + g; hl = Math.max(hl, p.h); w = Math.max(w, x); });
    return { pos, w: w - g + 4, h: y + hl + 4 };
  }
  function tuiles(f) {
    const nx = Math.ceil(f.w / PAS.x), ny = Math.ceil(f.h / PAS.y), t = [], touche = new Set();
    const marque = q => touche.add(Math.floor(q.x / PAS.x) + ',' + Math.floor(q.y / PAS.y));
    f.pos.forEach(({ p, x, y }) => {
      const c = p.coupeLigne; c.forEach((a, i) => { const b = c[(i + 1) % c.length], n = Math.ceil(dist(a, b) / 4) || 1; for (let k = 0; k <= n; k++) marque(P(x + a.x + (b.x - a.x) * k / n, y + a.y + (b.y - a.y) * k / n)); });
      for (let u = 10; u < p.w; u += 25) for (let v = 10; v < p.h; v += 25) if (dedans(P(u, v), c)) marque(P(x + u, y + v));
    });
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) if (touche.has(c + ',' + r)) t.push({ c, r, n: t.length + 1, nom: String.fromCharCode(65 + r) + (c + 1) });
    return { nx, ny, t };
  }
  function feuille(pieces, format) {
    if (format === 'traceur') { const f = range(pieces, Math.max(800, ...pieces.map(p => p.w))); return { ...f, nx: 1, ny: 1, t: [] }; }
    let best; for (let k = 1; k <= 7; k++) { if (pieces.some(p => p.w + 4 > k * PAS.x) && k < 7) continue; const f = range(pieces, k * PAS.x - 4), t = tuiles(f); const sc = t.t.length + .35 * Math.max(t.nx, t.ny); if (!best || sc < best.sc) best = { ...f, ...t, sc }; }
    return best;
  }

  /* ---------- PDF vectoriel, en mm, origine en haut à gauche ---------- */
  const WIN = { '€': 128, '’': 146, '‘': 145, '“': 147, '”': 148, 'œ': 156, 'Œ': 140, '•': 149, '…': 133, '–': 150 };
  const enc = s => [...String(s)].map(c => { const k = WIN[c] ?? c.charCodeAt(0); const v = k > 255 ? (c.trim() ? 63 : 32) : k === 8239 ? 32 : k; return v < 32 ? ' ' : '()\\'.includes(String.fromCharCode(v)) ? '\\' + String.fromCharCode(v) : v > 126 ? '\\' + v.toString(8) : String.fromCharCode(v); }).join('');
  const larg = (s, t) => [...String(s)].reduce((a, c) => a + (/[ilj.,'’:;|!()I ]/.test(c) ? .27 : /[mwMW]/.test(c) ? .84 : /[A-Z]/.test(c) ? .68 : .54), 0) * t;
  function crayon() {
    const o = [], f = v => (Math.round(v * 1000) / 1000).toString();
    return {
      o,
      trait(pts, { e = .3, tirets, c = '0 0 0', ferme, fond } = {}) { o.push(`${c} RG ${fond ? fond + ' rg' : ''} ${e} w [${tirets || ''}] 0 d ${pts.map((p, i) => f(p.x) + ' ' + f(p.y) + (i ? ' l' : ' m')).join(' ')} ${ferme ? 'h ' : ''}${fond ? 'B' : 'S'}`); },
      texte(s, x, y, t = 4, { rot = 0, gras, c = '0 0 0', centre } = {}) { const a = Math.cos(rot), b = Math.sin(rot); if (centre) { const l = larg(s, t) / 2; x -= a * l; y -= b * l; } o.push(`BT ${c} rg /${gras ? 'F2' : 'F1'} ${t} Tf ${f(a)} ${f(b)} ${f(b)} ${f(-a)} ${f(x)} ${f(y)} Tm (${enc(s)}) Tj ET`); },
      para(s, x, y, lm, t = 3.7, opt) { let l = ''; const h = t * 1.42; String(s).split(' ').forEach(m => { if (l && larg(l + ' ' + m, t) > lm) { this.texte(l, x, y, t, opt); y += h; l = m; } else l = l ? l + ' ' + m : m; }); this.texte(l, x, y, t, opt); return y + h; }
    };
  }
  const dec = (pts, x, y) => pts.map(p => P(p.x + x, p.y + y));
  function dessinePiece(k, { p, x, y }, sous) {
    k.trait(dec(p.coupeLigne, x, y), { e: .5, ferme: true });
    k.trait(dec(p.couture, x, y), { e: .25, tirets: '3 2', ferme: true, c: '.45 .45 .45' });
    p.segs.filter(s => s.t === 'pli').forEach(s => { k.trait(dec(s.pts, x, y), { e: .9 }); const a = s.pts[0], b = s.pts[1]; k.texte('Placer sur le pli du tissu', x + (a.x + b.x) / 2 + 6, y + (a.y + b.y) / 2, 4, { rot: -Math.PI / 2, centre: true }); });
    p.lignes.forEach(l => { const q = dec(l.pts, x, y); k.trait(q, { e: l.s === 'repere' ? .4 : .3, tirets: l.s === 'pliure' ? '8 2 1.5 2' : l.s === 'repere' ? '2 1.2' : '' }); if (l.txt) k.texte(l.txt, q[0].x + 3, q[0].y + 6, 3.4); });
    p.crans.forEach(c => k.trait(dec(c, x, y), { e: .7 }));
    const [a, b] = dec(p.fil, x, y); k.trait([a, b], { e: .35 }); [[a, 1], [b, -1]].forEach(([q, s]) => k.trait([P(q.x - 2, q.y + 5 * s), q, P(q.x + 2, q.y + 5 * s)], { e: .35 }));
    const rot = p.etroit ? -Math.PI / 2 : 0, cx = x + (p.etroit ? p.w * .5 : p.c.x - Math.min(20, p.w * .06)), cy = y + p.c.y, L = (s, i, t, g) => k.texte(s, cx + (rot ? i : 0), cy + (rot ? 0 : i), t, { rot, centre: true, gras: g });
    const g = p.etroit ? Math.min(1, p.w / 80) * .8 : 1; L(p.nom, 0, 8 * g, true); L('Couper ' + p.coupe, 8 * g, 4.8 * g); L(sous, 15 * g, 3.8 * g);
  }
  function pdf(o, cfg) {
    const A = { w: 210, h: 297 }, pages = [], k0 = crayon(), M = MODELES[o.modele], f = feuille(o.pieces, cfg.format), K = 72 / 25.4;
    f.pos.forEach(q => dessinePiece(k0, q, o.nom + ', ' + cfg.sous));
    // le vêtement : image et croquis
    const im = [], met = (kk, g, x, y, w, h) => { const e = Math.min(w / g.w, h / g.h), a = g.w * e, b = g.h * e, X = x + (w - a) / 2; im.includes(g) || im.push(g); kk.o.push(`q ${a} 0 0 ${-b} ${X} ${y + b} cm /I${im.indexOf(g)} Do Q`); return { x: X, y, w: a, h: b }; };
    if (cfg.photo || cfg.croquis?.length) {
      const kk = crayon(); kk.texte(o.nom, 15, 24, 11, { gras: true }); kk.texte(cfg.sous, 15, 32, 4.6); let bas; const cr = cfg.croquis || [];
      if (cfg.photo) { const f = met(kk, cfg.photo, 15, 40, 122, 153); kk.texte('Image générée par IA, indicative. Le tracé fait foi.', 15, 40 + f.h + 6, 3.6); cr.forEach((g, i) => { const z = met(kk, g, 143, 40 + i * 80, 52, 66); kk.texte(g.titre, 169, 40 + i * 80 + z.h + 6, 3.8, { centre: true }); }); bas = 40 + Math.max(f.h, cr.length * 80) + 18; }
      else { const w = 180 / cr.length; bas = 40; cr.forEach((g, i) => { const z = met(kk, g, 15 + i * w, 42, w - 6, 150); kk.texte(g.titre, 15 + i * w + (w - 6) / 2, 42 + z.h + 7, 4, { centre: true }); bas = Math.max(bas, 42 + z.h + 20); }); }
      if (o.details.length) { kk.texte('Détails décoratifs', 15, bas, 4.8, { gras: true }); bas += 6.5; o.details.forEach(d => { bas = kk.para('• ' + d, 15, bas, 180, 3.8); }); }
      if (cfg.mention) kk.para(cfg.mention, 15, 272, 180, 3.2, { c: '.35 .35 .35' }); pages.push({ k: kk, ...A });
    }
    // couverture
    let k = crayon(), y = 24;
    k.texte(o.nom, 15, y, 11, { gras: true }); k.texte(cfg.sous, 15, y + 8, 4.6); y += 20;
    const bloc = (t, x, yy) => { k.texte(t, x, yy, 4.8, { gras: true }); return yy + 6.5; };
    let a = bloc('Réglages', 15, y), b = bloc('À prévoir', 110, y);
    [...cfg.lignes].forEach(l => { a = k.para(l, 15, a, 88, 3.8); });
    [`Tissu : ${cfg.tissu}`, `Métrage : ${(o.plan.metrage / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} m en ${cfg.laize} cm de large`, ...o.fournitures].forEach(l => { b = k.para(l, 110, b, 85, 3.8); });
    y = Math.max(a, b) + 6; y = bloc('Imprimer à 100 %, sans ajuster à la page', 15, y);
    y = k.para('Mesurer ce carré avant de couper : il doit faire 5 cm de côté. Sinon, corriger l’échelle dans la fenêtre d’impression.', 72, y + 2, 122, 3.8) - 13;
    k.trait([P(15, y), P(65, y), P(65, y + 50), P(15, y + 50)], { e: .4, ferme: true }); k.texte('5 cm', 40, y + 27, 5, { centre: true });
    let z = y + 18; ['Ligne pleine : couper', 'Tirets : ligne de couture, marges comprises', 'Trait court au bord : cran', 'Double flèche : droit-fil, parallèle à la lisière'].forEach(l => { k.texte('• ' + l, 72, z, 3.8); z += 6; });
    y += 62; y = bloc(f.t.length ? `Assembler les ${f.t.length} pages de patron` : 'Vue de la feuille', 15, y);
    if (f.t.length) y = k.para('Couper le bord gauche et le bord haut sur le trait, puis coller sur la page voisine jusqu’au repère en losange.', 15, y, 180, 3.8) + 1;
    const e = Math.min(180 / Math.max(f.w, f.nx * PAS.x * (f.t.length ? 1 : 0)), (282 - y) / Math.max(f.h, f.ny * PAS.y * (f.t.length ? 1 : 0)));
    const mini = (kk, pos, x0, y0, s) => pos.forEach(({ p, x, y, mir }) => { const fx = v => mir ? p.w - v : v; kk.trait(p.coupeLigne.map(q => P(x0 + (x + fx(q.x)) * s, y0 + (y + q.y) * s)), { e: .25, ferme: true, fond: '.93 .95 1' }); kk.texte(p.nom, x0 + (x + fx(p.c.x)) * s, y0 + (y + p.c.y) * s, 2.8, { centre: true, rot: p.etroit ? -Math.PI / 2 : 0 }); });
    mini(k, f.pos, 15, y, e);
    f.t.forEach(t => { const x = 15 + t.c * PAS.x * e, yy = y + t.r * PAS.y * e, w = PAS.x * e, h = PAS.y * e; k.trait([P(x, yy), P(x + w, yy), P(x + w, yy + h), P(x, yy + h)], { e: .15, ferme: true, c: '.3 .4 .8' }); k.texte(t.nom, x + 1, yy + 3.2, 2.8, { c: '.2 .3 .7' }); });
    pages.push({ k, ...A });
    // coupe et montage
    k = crayon(); y = 22; k.texte('Coupe et montage', 15, y, 8, { gras: true }); y += 11;
    y = k.para(!o.plan.pos.length ? `Tissu déplié en une seule épaisseur, laize ${cfg.laize} cm.` : `Tissu endroit contre endroit, laize ${cfg.laize} cm. ` + (o.plan.bords ? 'En haut : lisières ramenées au milieu, un pli de chaque côté. Dessous : pli à gauche.' : 'Le pli est à gauche.'), 15, y, 180, 3.8);
    const Q2 = o.planPlat, s = Math.min(88 / Math.max(o.plan.w, Q2 ? Q2.w : 0), (Q2 ? 222 : 235) / (o.plan.h + (Q2 ? Q2.h : 0))); if (Q2) { const y2 = y + o.plan.h * s + (o.plan.pos.length ? 9 : 4); k.texte(`Tissu déplié, endroit vers vous : ${(Q2.metrage / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} m`, 15, y2 - 2.5, 3.4, { gras: true }); k.trait([P(15, y2), P(15 + Q2.w * s, y2), P(15 + Q2.w * s, y2 + Q2.h * s), P(15, y2 + Q2.h * s)], { e: .2, ferme: true, c: '.5 .5 .5' }); mini(k, Q2.pos, 15, y2, s); } if (o.plan.pos.length) k.trait([P(15, y), P(15 + o.plan.w * s, y), P(15 + o.plan.w * s, y + o.plan.h * s), P(15, y + o.plan.h * s)], { e: .2, ferme: true, c: '.5 .5 .5' }); if (o.plan.pos.length) k.trait([P(15, y), P(15, y + o.plan.h * s)], { e: .8 }); if (o.plan.bords) k.trait([P(15 + o.plan.w * s, y), P(15 + o.plan.w * s, y + o.plan.yd * s)], { e: .8 }); mini(k, o.plan.pos, 15, y, s);
    let gx = 112, gl = 82; const saut = h => { if (yy + h < 284) return; pages.push({ k, ...A }); k = crayon(); gx = 15; gl = 180; yy = 24; };
    let yy = bloc('Montage', 112, y + 2); o.gamme.forEach((g, i) => { saut(larg(g, 3.8) / (gl - 8) * 5.4 + 8); k.texte(i + 1 + '.', gx, yy, 3.8, { gras: true }); yy = k.para(g, gx + 7, yy, gl - 8, 3.8) + 1.5; });
    if (o.notes.length) { saut(30); yy = bloc('À régler à la main, non calculé', gx, yy + 4); o.notes.forEach(n => { saut(16); yy = k.para('• ' + n, gx, yy, gl, 3.8) + 1; }); }
    saut(30); yy = bloc('Contrôles du tracé', gx, yy + 4); o.controles.forEach(c => { saut(12); yy = k.para(`${c.ok ? 'OK' : 'À revoir'} : ${c.nom}, ${c.detail}`, gx, yy, gl, 3.5) + .8; }); saut(22);
    k.para('Patron généré par une maquette, non essayé sur tissu. Coudre une toile d’essai avant de couper le tissu définitif.', gx, yy + 5, gl, 3.6, { gras: true });
    pages.push({ k, ...A });
    if (f.t.length) f.t.forEach(t => {
      k = crayon(); k.o.push('q 10 10 190 277 re W n 1 0 0 1 ' + (10 - t.c * PAS.x) + ' ' + (10 - t.r * PAS.y) + ' cm /P Do Q');
      const x1 = 10, x2 = 190, y1 = 10, y2 = 277, xm = 100, ym = 143.5, gr = { e: .15, c: '.35 .45 .8' };
      k.trait([P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)], { ...gr, ferme: true });
      const lo = (x, y) => k.trait([P(x, y - 3), P(x + 3, y), P(x, y + 3), P(x - 3, y)], { ...gr, ferme: true }); lo(x1, ym); lo(x2, ym); lo(xm, y1); lo(xm, y2);
      k.texte(`${t.nom}   page ${t.n} sur ${f.t.length}   ${o.nom}`, x1 + 3, y2 - 3, 3.4, { c: '.25 .35 .7' }); pages.push({ k, ...A });
    });
    else { k = crayon(); const w = Math.max(f.w + 20, 841), h = f.h + 40; k.o.push('q 1 0 0 1 10 10 cm /P Do Q'); k.trait([P(12, h - 25), P(62, h - 25)], { e: .5 }); k.texte('Contrôle : ce trait fait 5 cm', 66, h - 24, 4); pages.push({ k, w, h }); }
    // écriture du fichier
    const ob = []; const flux = (d, x = '') => `<< ${x}/Length ${d.length} >>\nstream\n${d}\nendstream`;
    ob[1] = '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>';
    ob[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'; ob[4] = ob[3].replace('/Helvetica', '/Helvetica-Bold');
    ob[5] = flux(k0.o.join('\n'), `/Type /XObject /Subtype /Form /BBox [-20 -20 ${Math.ceil(f.w + 40)} ${Math.ceil(f.h + 40)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> `);
    const ids = pages.map((p, i) => { const n = 6 + i * 2; ob[n + 1] = flux(`q ${K} 0 0 ${-K} 0 ${p.h * K} cm\n${p.k.o.join('\n')}\nQ`); ob[n] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${(p.w * K).toFixed(3)} ${(p.h * K).toFixed(3)}] /Contents ${n + 1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /P 5 0 R ${im.map((_, j) => `/I${j} ${6 + pages.length * 2 + j} 0 R`).join(' ')} >> >> >>`; return n; });
    im.forEach((g, j) => ob[6 + pages.length * 2 + j] = flux(g.bin, `/Type /XObject /Subtype /Image /Width ${g.w} /Height ${g.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode `));
    ob[2] = `<< /Type /Pages /Kids [${ids.map(i => i + ' 0 R').join(' ')}] /Count ${ids.length} >>`;
    let s0 = '%PDF-1.4\n'; const pos = []; for (let i = 1; i < ob.length; i++) { pos[i] = s0.length; s0 += `${i} 0 obj\n${ob[i]}\nendobj\n`; }
    const xr = s0.length; s0 += `xref\n0 ${ob.length}\n0000000000 65535 f \n` + pos.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${ob.length} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`;
    return { octets: Uint8Array.from(s0, c => c.charCodeAt(0)), pages: pages.length, feuille: f };
  }
  const laizes = pieces => [110, 140, 150, 280].map(l => ({ laize: l, ...planCoupe(pieces.filter(p => !p.tissu), l * 10) }));
  return { MODELES, laizes, borne, calcule, feuille, pdf, PAS, long, boite, outils: { P, add, dist, long, cub, quad, surCourbe, rect, dedans, centre, aire } };
})();
if (typeof module !== 'undefined') module.exports = Moteur;
