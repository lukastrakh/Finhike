# Finhike.fi – määrittely Claude Codelle

Dec 7, 2026 · Luka

## Ohje Claude Codelle

Finhike.fi on koko Suomen kattava retkeilypalvelu: laavut, kodat, tuvat ja tulipaikat kartalla, automaattisesti kootut ja pisteytetyt vaellusreitit suodattimineen sekä tekoälyn tekemä varustelista jokaiselle reitille. Tämä dokumentti on projektin päätöslähde.

Toimintatapa:

1. Lue koko dokumentti ennen koodausta. Tallenna se projektin juureen nimellä `SPEC.md` ja luo lisäksi lyhyt `CLAUDE.md`, jossa on pino, komennot ja koodikäytännöt.
2. Toteuta vaiheittain osion *Vaiheistus ja hyväksymiskriteerit* mukaan. Älä aloita seuraavaa vaihetta ennen kuin edellisen kriteerit täyttyvät.
3. Jos tämä dokumentti ja todellisuus ovat ristiriidassa (rajapinta muuttunut, ilmaistason raja ylittyy), pysähdy ja kysy. Älä keksi ratkaisua hiljaa.
4. Kaikki käyttäjälle näkyvä teksti suomeksi i18n-avainten kautta. Koodi, kommentit ja tietokannan nimet englanniksi.
5. Kaikki säädettävät luvut (pisteiden painot, vaikeusrajat, käyttörajat) yhteen konfiguraatiotiedostoon, ei koodiin kovakoodattuna.

## Visio ja kohderyhmä

Palvelu tehdään ensin harrasteprojektina, mutta arkkitehtuuri varautuu myöhempään liiketoimintaan.

| Asia | Päätös |
|---|---|
| Kohderyhmät | Aloittelijat, perheet ja päiväretkeilijät, kokeneet vaeltajat |
| Käyttöliittymän periaate | Kaksi tasoa: aloittelijalle ohjaava perusnäkymä, kokeneelle tiiviit lisätiedot ja lisäsuodattimet |
| Kieli | Suomi. i18n (esim. next-intl) rakennetaan heti, englanti lisätään vaiheessa 3 |
| Laitteet | Työpöytä ja mobiili tasapuolisesti: suunnittelu isolla näytöllä, käyttö maastossa puhelimella. Täysin responsiivinen |
| Alue | Koko Suomi heti, sekä kohteet että reitit |
| Nimi | Finhike.fi |

Erottautuminen Retkikartasta ja Luontoon.fi:stä: valmiit suodatettavat reittipaketit (”2 yötä, helppo, järven rannalla, yöt laavuilla”), läpinäkyvä pisteytys ja henkilökohtainen varustelista.

## Tekninen pino ja budjetti

Pino on Next.js + Supabase + Vercel + tekoäly-API (OpenAI oletuksena, Anthropic vaihtoehtona), ja kuukausibudjetti alkuvaiheessa on 0–20 €.

| Kerros | Valinta |
|---|---|
| Frontend | Next.js (App Router) + TypeScript, Tailwind CSS |
| Kartta | MapLibre GL JS, MML:n avoin taustakartta (vektori- tai rasteritiilet, ilmainen API-avain), vaihto ilmakuvaan |
| Tietokanta | Supabase Postgres + PostGIS: sovelluksen data (kohteet, reitit, käyttäjät, konfiguraatio) |
| Reititys | Sama Supabase-projekti, pgRouting. Reititysverkko sisältää vain merkityt retkeily- ja ulkoilureitit (Lipas + OSM:n route=hiking/foot) ja enintään 1000 m yhdyspolut yöpymispaikoille. Ei omaa palvelinta. Päätös 7.12.2026, ks. *Reitityskokeen tulokset* |
| Kirjautuminen | Supabase Auth: Google ja Apple (vaihe 2) |
| Tiedostot | Supabase Storage (kuvat) |
| Hostaus | Vercel Hobby |
| Ajastetut työt | GitHub Actions cron (viikoittainen datahaku), ei Vercelin cronia raskaisiin töihin |
| Tekoäly | Vaihdettava palveluntarjoaja `AI_PROVIDER`-muuttujalla: `openai` (oletus) tai `anthropic`. Halpa nopea malli hakuun, moderointiin ja reittikuvauksiin, parempi malli varustelistaan. Mallinimet konfiguraatiossa, ks. *Tekoälytoiminnot* |
| Sää | Ilmatieteen laitoksen avoin data (WFS) |
| Korkeus | MML:n korkeusmalli (nousumetrit ja korkeusprofiilit, esilaskettu tuonnissa) |
| Analytiikka | Google Analytics 4 (suostumuksen takana, ks. juridiikka) |

Ilmaistasojen rajat, jotka koodin pitää huomioida:

- **Supabase Free**: tietokanta 500 Mt, tiedostot 1 Gt, projekti pysähtyy viikon käyttämättömyyden jälkeen. Geometriat yksinkertaistetaan (ST_Simplify) näyttöä varten. Seuraa tietokannan kokoa tuontiskriptissä ja varoita 400 Mt:n kohdalla. Koko polku- ja tieverkko ei mahtuisi rajaan, joten reititysverkkoon otetaan vain merkityt reitit (noin 20 Mt koko Suomelle, ks. *Reitityskokeen tulokset*).
- **Kuvat** pakataan selaimessa WebP-muotoon, pisin sivu enintään 1600 px, ennen latausta.
- **Vercel Hobby** on vain ei-kaupalliseen käyttöön. Ansainnan alkaessa siirrytään Pro-tasolle tai muualle.
- **Tekoälykulut**: kova kuukausiraja käytössä olevan palveluntarjoajan konsolissa (OpenAI tai Anthropic), reittikuvaukset generoidaan kerran ja tallennetaan, varustelistat välimuistiin samoilla syötteillä.
- **Ajoaika**: alkuun linnuntie × kerroin (konfiguroitava, oletus 1,3 ja 70 km/h). Oikea ajoaika vaiheessa 3.

## Datalähteet, tuonti ja päivitys

Lipas on päälähde, OSM täydentää. Kaikki tuodaan omaan tietokantaan viikoittain, eikä käyttäjän selain kutsu lähderajapintoja suoraan.

| Lähde | Mitä | Rajapinta | Lisenssi |
|---|---|---|---|
| Lipas (JYU) | Laavut, kodat, tuvat, tulipaikat, ulkoilureitit, luontopolut, näköalapaikat, pysäköinti | REST `https://lipas.fi/rest/` ([dokumentaatio](https://github.com/lipas-liikuntapaikat/lipas-api)), WFS `https://lipas.fi/geoserver/lipas/ows` | CC BY 4.0 |
| OpenStreetMap | Puuttuvat kohteet, merkityt reitit (route=hiking/foot-relaatiot) reititykseen, polkuverkko vain yhdyspolkujen laskentaan tuonnissa, vesistöt, WC:t, vesipisteet | Geofabrikin Suomi-extract (.pbf) + osmium-suodatus. Ei Overpassia koko maan hakuun | ODbL |
| SYKE | Luonnonsuojelualueet ja kansallispuistot (suodatin ja vapaan telttailun rajoitukset) | Avoin paikkatietoaineisto | CC BY 4.0 |
| MML | Taustakartta, korkeusmalli | Avoimet rajapinnat, ilmainen API-avain | CC BY 4.0 |
| Ilmatieteen laitos | Sääennuste varustelistaa varten | Avoin WFS | CC BY 4.0 |
| Wikimedia Commons | Kohteiden ja reittien kuvat | Geosearch API | Kuvakohtainen, tekijä ja lisenssi näytetään |

Tuontiputki (`scripts/import`, Python: pyosmium, shapely, networkx; ajetaan GitHub Actionsissa kerran viikossa, `.github/workflows/import.yml`). Raja-arvot tulevat `app_config`-asetuksista ja tyyppikartoitukset `config/place-types.ts`:stä (`scripts/import/print-config.ts`). Kaikki kirjoitetaan yhdessä transaktiossa, joten epäonnistunut ajo ei jätä puolikasta dataa:

1. Hae Lipaksesta kaikki relevantit tyypit. Huom: Lipaksen tyyppiluokitus uudistettiin tammikuussa 2025, joten tyyppikoodit kartoitetaan omiin kategorioihin konfiguraatiotiedostossa (`config/place-types.ts`), ei kovakoodattuna.
2. Hae OSM-extract ja suodata: `amenity=shelter` (shelter_type lean_to, basic_hut, weather_shelter), `tourism=wilderness_hut`, `tourism=camp_site`, `leisure=firepit`, `amenity=toilets`, `amenity=drinking_water`, `tourism=viewpoint`, `amenity=parking` (vain reittien läheltä), `route=hiking|foot`-relaatiot jäsenwayineen, polkuverkko `highway=path|footway|track|bridleway` (vain yhdyspolkujen laskentaan, ei tallenneta) ja vesistöt. Merkittyjen reittien läheltä luetaan lisäksi autotiet (`config/place-types.ts` → `osmRoadHighways`), rakennukset ja `landuse=residential`-alueet. Niitä ei tallenneta, vaan niistä lasketaan kaarikohtaiset rauhallisuusluvut ja vapaan telttailun ehdokaspaikat (lisätty 8.12.2026, vaihe 1 kohta 5).
3. Yhdistä tuplat: sama kategoria ja alle 50 m väli → yksi kohde, Lipaksen tiedot voittavat, OSM-id talteen `source_refs`-kenttään.
4. Laske kohteille johdetut tiedot: etäisyys vesistöön, onko suojelualueella, lähin pysäköinti.
5. Rakenna reititysgraafi (pgRouting) vain merkityistä reiteistä: Lipaksen reitit (4405 retkeilyreitti, 4404 luontopolku, 4406 monikäyttöreitti, 4403 kävelyreitti) ja OSM:n route=hiking/foot-relaatioiden jäsenwayt. Poista päällekkäiset osuudet (alle 15 m toisistaan), yhdistä alle 25 m raot, ja lisää jokaiselle yöpymispaikalle enintään 1000 m yhdyspolku OSM:n polkuverkkoa pitkin (alle 30 m: suora yhteys; jos polkua ei löydy, suora yhteys enintään 100 m). Lisää reittiviivalle solmu jokaisen enintään 300 m päässä olevan pysäköintipaikan kohdalle. Laske kaarille pituus, nousu ja maastoluokka sekä rauhallisuusluvut: tienpäällinen osuus (alle `scoring.onRoadM`), keskietäisyys rakennuksista ja asuinalueista (katto `scoring.settlementCapM`) ja tienylitykset. Vapaan telttailun ehdokaspaikat valitaan merkittyjen reittien varrelta (`wildCamping.*`): vähintään 100 m suojelualueiden rajasta (`wildCamping.minDistanceFromProtectedM`, marginaali graafin solmuun kohdistuksen ja rajausten yksinkertaistuksen vuoksi; lisätty 8.12.2026), vähintään 150 m rakennuksista ja asuinalueista, vähintään 500 m muista yöpymispaikoista ja vähintään 1,5 km toisistaan; lähellä vettä olevat voittavat. Paikat saavat graafiin oman solmun ja tallennetaan `wild_camp_spots`-tauluun. Raja-arvot konfiguraatiossa (`routing.connectorMaxM`, `routing.startPointMaxSnapM` ym.).
6. Merkitse kohteet, jotka katosivat lähteestä, tilaan `removed` (ei poisteta heti, koska niihin voi liittyä arvioita). Kohde tunnistetaan ajosta toiseen `source_refs`-tunnisteiden perusteella, joten sen id säilyy. Jos jokin lähde palauttaa alle 80 % edellisen ajon määrästä (`import.minSourceRatio`), ajo keskeytyy eikä kirjoita mitään.
6b. Korkeus: MML:n korkeusmalli 2 m (WCS `korkeusmalli_2m`) haetaan 10 km ruutuina 25 m resoluutioon skaalattuna. Kaarille lasketaan nousu ja lasku (3 m:n kynnys) sekä korkeusprofiili 25 m välein. Muuttumattomien kaarien arvot käytetään uudelleen (`geom_hash`), ja ruudut ovat Actionsin välimuistissa.
7. Kirjaa ajo `import_runs`-tauluun: määrät, muutokset, virheet, tietokannan koko.

Ajo pitää myös ilmaisen Supabase-projektin hereillä.

## Tietomalli

Ydinoliot ovat kohteet, reititysverkko ja reitit. Käyttäjäsisällön taulut tehdään vaiheessa 2, mutta niiden viiteavaimet huomioidaan jo vaiheessa 1. Kaikki geometriat EPSG:4326, laskenta tarvittaessa EPSG:3067 (ETRS-TM35FIN).

| Taulu | Keskeiset kentät | Vaihe |
|---|---|---|
| `places` | id, category (lean_to, kota, wilderness_hut, reservable_hut, campfire, camp_site, viewpoint, parking, toilet, water), name, geom, description, source (lipas/osm), source_refs, attributes (jsonb: polttopuut, kapasiteetti, varattava, esteettömyys), near_water_m, in_protected_area, nearest_parking_id, nearest_parking_m, vertex_id (reititysverkon solmu), status (active/removed), updated_at | 1 |
| `path_edges` | id, geom, length_m, ascent_m, descent_m, elevation_m (profiili), terrain_class (marked_trail/connector), source (lipas_route/osm/connector), source_vertex, target_vertex, near_water_share, protected_share, road_share, settlement_m, road_crossings, geom_hash | 1 |
| `wild_camp_spots` | vertex_id, geom, near_water_m (vapaan telttailun ehdokkaat, tuonti korvaa joka viikko) | 1 |
| `path_vertices` | id, geom (reititysverkon solmut) | 1 |
| `protected_areas` | source_key, name, kind (national_park/strict_reserve/nature_reserve), type_code, type_name, geom (SYKE, yksinkertaistettu) | 1 |
| `official_routes` | Lipaksen valmiit reitit: id, name, geom, length_m, route_type, lipas_id, description | 1 |
| `osm_routes` | OSM:n merkityt reittirelaatiot (route=hiking/foot) kartan reittitasolle: osm_id, name, route, geom, length_m (oma laskenta). Korvataan joka tuonnissa | 1 |
| `routes` | id, slug, name, kind (official/generated/curated), trust_badge (official/generated/user_verified/editors_pick), geom, length_km, days, ascent_m, descent_m, connector_km, difficulty, route_shape (loop/partial_out_and_back/out_and_back/point_to_point), season (summer/winter/both), edge_reuse, score_computed, score_subscores (jsonb), score_final, review_count, ai_description, ai_description_hash, params_hash, start_place_id, end_place_id, expires_at, created_at | 1 |
| `route_stages` | route_id, day_no, geom, length_km, ascent_m, descent_m, connector_km, difficulty, start_place_id, end_place_id, end_point, overnight_type (hut/lean_to/camp_site/wild_camp) | 1 |
| `route_searches` | params_hash, params, route_ids (järjestyksessä), timed_out, stats, expires_at (hakuvälimuisti, myös tyhjät tulokset) | 1 |
| `route_score_distribution` | metric, breakpoints (persentiilit 0–100), sample_size (pisteytyksen viitejakauma) | 1 |
| `route_places` | route_id, place_id, km_from_start | 1 |
| `gear_lists` | id, route_id, inputs_hash, inputs (jsonb), result (jsonb), share_token, user_id (null ilman tiliä), created_at | 1 |
| `gear_items` | id, item_key (varusteen vakiotyyppi, esim. headlamp), name, category, typical_weight_g, is_safety | 1 |
| `partner_products` | id, item_key → gear_items, partner, product_name, price_eur, image_url, affiliate_url, valid_from, valid_until, active | 1 (rakenne; kumppanit vaiheessa 3) |
| `partner_clicks` | product_id, day, clicks (ei henkilötietoja) | 1 |
| `photos` | id, place_id/route_id, user_id, storage_path, source (user/commons/curated), author, license, moderation_status | 1 (Commons) / 2 (käyttäjät) |
| `profiles` | user_id, display_name, experience_level, owned_gear (jsonb) | 2 |
| `favorites`, `trip_plans` | user_id, route_id, gear_list_id, planned_date | 2 |
| `reviews` | id, route_id/place_id, user_id, rating (1–5), walked (bool), walked_at, text, moderation_status | 2 |
| `condition_reports` | id, place_id, user_id, type (destroyed/no_firewood/closed/other), text, expires_at (oletus +60 pv), confirmations | 2 |
| `moderation_queue` | id, target_type, target_id, reason, ai_verdict, status | 2 |
| `rate_limits` | key (ip-hash tai user_id), action, window_start, count | 1 |
| `import_runs` | id, started_at, finished_at, stats (jsonb), db_size_mb, errors | 1 |
| `app_config` | key, value (jsonb): painot, vaikeusrajat, käyttörajat | 1 |

Varautuminen ansaintaan: `partner_products` (kumppanituotteet varusteen vakiotyypille), `routes.sponsored` ja `places.sponsored` (bool, oletus false) sekä `profiles.is_premium` (vaihe 3). Kumppanituotteita näytetään vain, jos taulussa on aktiivinen tuote (tuotannossa ei vielä yhtään). Muita ei näytetä ennen vaihetta 3.

Row Level Security päälle kaikkiin tauluihin. Julkinen data on luettavissa kaikille, käyttäjädata vain omistajalle ja kirjoitus palvelinpuolen funktioiden kautta.

## Reittien kokoamisalgoritmi

Reitit ovat hybridiä: Lipaksen valmiit reitit (`official`), algoritmin hakuhetkellä kokoamat monipäiväiset ehdotukset (`generated`) ja käsin tehdyt (`curated`). Algoritmi käyttää vain merkittyjen reittien verkkoa ja yhdyspolkuja yöpymispaikoille, ja laskee reitit lennossa hakuhetkellä. Merkitsemättömiä polkuja ja teitä ei käytetä.

**Syöte**: aloitusalue (sijainti tai paikkakunta + enimmäisetäisyys), yöt (0–5), vaikeus, sallitut yöpymistavat, reittityyppi, sesonki ja valinnaiset lisäsuodattimet.

**Yöpymispaikat**: autio- ja varaustuvat (varaustupa merkitään ”vaatii varauksen”), laavut ja kodat, telttailu- ja leirintäalueet sekä vapaa telttailu jokamiehenoikeudella. Vapaan telttailun ehdokaspisteet luodaan polun varrelle, ja niiden pitää täyttää nämä ehdot:

- ei kansallispuistossa tai muulla suojelualueella (SYKE-rajaukset), paitsi alueen merkityillä telttapaikoilla
- vähintään 150 m asuinalueista ja rakennuksista (OSM landuse=residential ja building, etäisyys konfiguroitava)
- mieluiten alle 200 m vesistöstä
- reittisivulla aina huomautus: ”Vapaa telttailu – tarkista paikka ja maanomistajan ohjeet paikan päällä”

**Kaarien painot** (konfiguroitava): merkitty reitti 1,0, yhdyspolku 1,3. Yhdyspolkua ei käytetä läpikulkuun, jos merkitty reitti on vain vähän pidempi.

**Kulku**:

1. Valitse aloituspisteet: pysäköintipaikat (enintään 300 m merkitystä reitistä) ja reittien alkupisteet hakualueelta, enintään 30 lähintä, joista verkkoa pitkin pääsee vähintään yhdelle yöpymispaikalle päivämatkan sisällä.
2. Hae päivämatkaikkuna vaikeustason mukaan (konfiguraatiosta, ks. pisteytys).
3. Ketjuta päiviä beam-haulla (leveys 5): jokaisesta yöpymispaikasta etsitään pgRoutingilla seuraavat yöpymispaikat, jotka osuvat päivämatkaikkunaan.
4. Rengasreitillä viimeinen päivä palaa lähtöpisteeseen. Jos reitti käyttää samoja kaaria yli 20 % (konfiguroitava), sitä ei hylätä, vaan reittityypiksi tulee ”osittain edestakainen” (`partial_out_and_back`). Edestakaisella reitillä käännytään viimeisestä yöpymispaikasta. Päästä päähän -reitillä päätepisteenä on pysäköinti tai julkisen liikenteen pysäkki.
5. Laske jokaiselle ehdokkaalle pituus, nousu, vaikeus ja pisteet sekä merkitsemättömän polun osuus.
6. Karsi samankaltaiset: jos kaksi reittiä jakaa yli 70 % geometriasta, säilytä parempi.
7. Palauta enintään 20 parasta. Tallenna tulokset `routes`-tauluun (`kind=generated`) `params_hash`-avaimella seitsemäksi päiväksi, jotta sama haku ei laske uudelleen ja reitillä on pysyvä linkki.

**Toteutuksen tarkennukset (vaihe 1 kohta 5, 8.12.2026)**: funktio `public.search_routes` (Postgres, kutsutaan palvelimelta `lib/routes/search.ts`, välimuisti `route_searches`).

- Päivämatkaikkuna koskee rasitusmatkaa (pituus × kaaripaino), samoin kuin etappien valinnassa.
- Aloituspisteinä ovat pysäköintipaikat. Reittien alkupisteitä ilman pysäköintiä ei käytetä, koska niille ei ole tietoa saavutettavuudesta.
- Rengasreitin paluuosuus lasketaan uudelleen niin, että jo kuljetut kaaret maksavat `routing.loopReusePenalty` (oletus 4) kertaa enemmän. Ilman tätä lyhin paluu kulkee lähes aina samaa polkua.
- Toisto (`edge_reuse`) = se osuus kuljetusta matkasta, joka on kaarilla, joilla kuljetaan useammin kuin kerran. Lähtöön palaava reitti on rengasreitti, kun toisto on enintään 20 %, edestakainen vähintään 90 %:lla (`routing.outAndBackMinReuse`) ja muuten osittain edestakainen.
- Edestakainen reitti peilaa menomatkan yöpymispaikat. Parillisella yömäärällä kaksi paluupäivää yhdistetään, jos ne mahtuvat yhteen päivään.
- Päästä päähän -reitti päättyy toiseen pysäköintiin vähintään 2 km päähän lähdöstä. Jos reitti toistaa itseään yli 20 %, se hylätään, koska se on käytännössä edestakainen. Julkisen liikenteen pysäkit puuttuvat vielä (ks. avoimet kysymykset).
- Päiväretket (0 yötä): lähtö → laavu tai tupa → lähtö, lähtö → kaksi kohdetta → lähtö, ja lähtö → toinen pysäköinti.
- Reitti näytetään vain, jos sen laskettu vaikeus on haettu taso.

**Suorituskyky**: haku rajataan enintään 50 km säteelle aloituspisteestä, ja yhden haun aikaraja on 8 s. Jos aika loppuu, palautetaan siihen mennessä löydetyt ja näytetään ”Laajenna hakua”. Laskenta tehdään Postgres-funktiona Supabasessa, jotta graafidata ei liiku verkossa. Next.js-palvelin kutsuu funktiota palvelinpuolelta ja tallentaa tulokset `routes`-tauluun.

**Läpinäkyvyys**: reittisivulla näytetään luotettavuusmerkki ja etappikohtaisesti yhdyspolkujen kilometrit, esimerkiksi ”Sisältää 0,8 km merkitsemätöntä yhdyspolkua, kunto tuntematon”. Automaattinen ehdotus muuttuu käyttäjien vahvistamaksi, kun vähintään 3 käyttäjää on merkinnyt sen kuljetuksi ja keskiarvo on vähintään 3,5/5 (vaihe 2).

## Pisteytys ja vaikeus

Jokainen reitti saa pisteet 0–100: alussa datasta laskettu laatupiste, johon käyttäjäarviot sekoittuvat arvioiden määrän kasvaessa. Kaikki painot ja rajat ovat `app_config`-taulussa säädettäviä.

**Laskettu laatupiste** = 0,40 × maisema + 0,30 × rauhallisuus + 0,30 × palvelut, jokainen osapiste 0–100:

| Osapiste | Paino | Lasketaan |
|---|---|---|
| Maisema ja luonto | 40 % | Reitin osuus alle 200 m vesistöstä, näköalapaikat / 10 km, osuus suojelualueella |
| Rauhallisuus | 30 % | Osuus muualla kuin teillä, keskietäisyys asutuksesta, tienylitysten määrä / 10 km (käänteinen) |
| Palvelut | 30 % | Tauko- ja yöpymispaikkojen tiheys, vesipisteet, WC:t, tulipaikat / 10 km |

Osapisteiden raakaluvut normalisoidaan persentiileinä kaikkien reittien jakaumaa vasten (päivitetään viikoittaisessa tuonnissa), jotta 50 tarkoittaa tyypillistä suomalaista reittiä. Viitejakauma lasketaan Lipaksen valmiista reiteistä: ne sovitetaan reititysgraafin kaariin, ja raakaluvut lasketaan samalla tavalla kuin generoiduille reiteille (`refresh_score_distribution`, tuonnin lopussa).

Raakaluvut (toteutus 8.12.2026): maisema = osuus alle 200 m vedestä, näköalapaikat alle 300 m reitistä / 10 km, osuus suojelualueella. Rauhallisuus = osuus yli 10 m autotiestä, keskietäisyys rakennuksista ja asuinalueista (katto 1 km), tienylitykset / 10 km (käänteinen). Palvelut = yöpymispaikat, tulipaikat, vesipisteet ja WC:t alle 300 m reitistä / 10 km. Osapiste on sen raakalukujen persentiilien keskiarvo.

**Lopullinen piste** (bayesiläinen sekoitus, k = 5):

```
pisteet = \frac{k \cdot laskettu + n \cdot 20 \cdot \bar{a}}{k + n}
```

missä n on arvioiden määrä ja ā käyttäjien tähtiarvioiden keskiarvo (1–5, kerrottuna 20:llä asteikolle 0–100). Reittisivulla piste näytetään lukuna 0–100, ja klikkaamalla aukeaa osapisteiden erittely.

Saavutettavuus (pysäköinti, etäisyys tieltä, julkinen liikenne) ei vaikuta pisteisiin. Se näytetään erillisenä tietona ja suodattimena.

**Vaikeus** lasketaan päiväetappia kohden, ja vaikein yksittäinen kriteeri ratkaisee. Reitin taso on sen vaikeimman etapin taso.

| Taso | Matka / päivä | Nousu / päivä | Maasto |
|---|---|---|---|
| Helppo | ≤ 12 km | < 300 m | merkitty polku tai tie |
| Keskivaativa | 12–20 km | 300–700 m | polku, juurakkoa |
| Vaativa | > 20 km | > 700 m | merkitsemätön, tunturi tai suo |

Maastokriteeri toteutetaan merkitsemättömän yhdyspolun osuutena etapista: yli 10 % → keskivaativa, yli 30 % → vaativa (`difficulty.terrain`). Tunturi- ja suomaastosta ei ole vielä dataa.

Reittien kokoamisessa päivämatkan alaraja on helpolla 5 km ja yläraja vaativalla 30 km (vahvistettu 7.12.2026, konfiguroitava). Päiväretkellä (0 yötä) samat rajat koskevat koko reittiä. Talvisesongissa matkarajat kerrotaan konfiguroitavalla kertoimella (oletus 0,7).

## Haku ja suodattimet

Haku on vapaatekstihaku, jonka tekoäly muuttaa suodattimiksi. Haku ja tulokset ovat sivulla `/suunnittele` (9.12.2026); etusivun hakukenttä vie sinne. Suodattimet näkyvät sen jälkeen hakukentän alla pudotusvalikoiden teksteinä (esim. ”2 yötä”, ”Helppo”), ja niitä voi säätää myös käsin. Suodattimien tila tallentuu URL-parametreihin, jotta hakua voi jakaa ja selaimen takaisin-nappi toimii.

| Suodatin | Arvot | Näkyvyys |
|---|---|---|
| Kesto | Päiväretki / 1 yö / 2 yötä / 3+ yötä | Perus |
| Vaikeus | Helppo / keskivaativa / vaativa | Perus |
| Yöpymistapa | Teltta / autiotupa / laavu (monivalinta) | Perus |
| Etäisyys minusta | Selaimen sijainti tai paikkakunta + ajoaika (≤ 30 min / 1 h / 2 h / 3 h / koko Suomi) | Perus |
| Reittityyppi | Rengas / osittain edestakainen / edestakainen / päästä päähän | Lisä |
| Sesonki | Kesä / talvi | Lisä |
| Pisteraja | Vähintään 0–100 (liukusäädin) | Lisä |
| Julkinen liikenne | Aloituspiste alle 1 km pysäkiltä | Lisä |
| Vesistön lähellä | Yöpymispaikat alle 200 m vesistöstä | Lisä |
| Kansallispuisto / suojelualue | Reitti kulkee vähintään osittain suojelualueella | Lisä |

**Tekoälyhaku** (`fast`-malli, rakenteinen tuloste): syöte on käyttäjän teksti, ja tuloste on JSON-skeemaan sidottu suodatinobjekti (esim. `{nights: 2, difficulty: "easy", overnight: ["lean_to"], near: "Tampere", near_water: true}`). Paikannimi geokoodataan erikseen (esim. MML:n tai OSM Nominatimin avoin geokoodaus, välimuistiin). Jos teksti ei ole retkihaku, palautetaan tyhjä suodatin ja ohjeteksti. Käyttöraja: 20 hakua / vrk / IP ilman tiliä.

**Toteutuksen tarkennukset (vaihe 1 kohta 6, 8.12.2026)**:

- **Käyttöliittymä**: sama haku on etusivulla (tulokset kortteina heron alla) ja karttasivulla (sivupaneelissa, tulosreitit kartalla aurora-värillä, valittu reitti valkoisena). Tekoälyhaun tulos näytetään poistettavina chippeinä, ja kaikki suodattimet voi muokata käsin suodatinpaneelissa. Lisäsuodattimet ovat avattavan osion takana.
- **URL-parametrit** ovat suomeksi: `q`, `kesto` (0–3, 3 = 3+), `vaikeus`, `yopyminen`, `paikka` + `lat`/`lon`, `ajoaika` (30/60/120/180/kaikki), `tyyppi`, `sesonki`, `pisteet`, `vesi=1`, `suojelu=1` ja `reitti` (valittu tulos). Tulos avautuu reittisivulle samoilla parametreilla (paluulinkki vie samoihin tuloksiin); karttasivulla ei ole retkihakua (9.12.2026). Reittisivu `/reitit/[slug]` tulee kohdassa 7.
- **Tekoälyhaku**: `POST /api/haku/tulkitse`. Malli palauttaa myös paikan likimääräiset koordinaatit. Sama teksti tulee `ai_cache`-taulusta 24 h, ja välimuistin avaimessa on palveluntarjoaja ja malli. Käyttöraja (`rate_limits`, avaimena IP:n HMAC) laskee vain oikeat tekoälykutsut. Jokainen kutsu kirjataan `ai_calls`-tauluun. ”Lähellä minua” pyytää selaimen sijainnin. Kansallispuisto/suojelualue asetetaan vain, kun teksti mainitsee sen suoraan.
- **Geokoodaus**: MML:n geokoodauspalvelu (`geographic-names`), välimuisti `geocode_cache` (`search.geocodeCacheDays`). Ehdokkaista valitaan ensin tekoälyn koordinaatteja lähin (`search.geocodeMatchKm`), muuten nimen täsmäävyys ja paikkatyyppi (kunta, kansallispuisto, kylä…).
- **Ajoaika → säde**: aika × `driving.averageSpeedKmh` / `driving.straightLineFactor` (1 h ≈ 54 km). Jos paikka on annettu ilman ajoaikaa, käytetään `search.defaultDriveTimeMin`. Uusia reittejä kootaan vain, kun haussa on paikka ja kesto. Jos vaikeutta ei ole valittu, kokoaja ajetaan kerran laajimmalla päivämatkaikkunalla (helpon minimi … vaativan maksimi), ja jokaisen reitin vaikeus luokitellaan jälkikäteen sen vaativimman etapin mukaan. Tulosraja `routing.maxResults` koskee tällöin jokaista vaikeutta erikseen. Säde on enintään `routing.maxSearchRadiusKm`. Mittaus 8.12.2026 ilman vaikeutta ja ilman välimuistia: Koli 1 yö 5,3 s (aiemmin kolme rinnakkaista ajoa noin 15 s), Koli 3+ yötä 7,8 s, Tampere 2 yötä 3,7 s ja Nuuksio päiväretki 7,0 s. Lisäksi mukaan tulevat viralliset reitit säteen sisältä.
- **Viralliset reitit hauissa**: pisteytyksen jakauman päivitys (`refresh_score_distribution`, ajetaan tuonnin lopuksi) tallentaa Lipaksen reitit `routes`-tauluun (`kind = official`). Haussa niiden päivät ja vaikeus lasketaan haetun keston mukaan: päivämatkan pitää mahtua vaikeuden päivämatkaikkunaan. Monipäiväisellä reitillä pitää olla hyväksytyn tyyppinen yöpymispaikka.
- **Vesistön lähellä**: monipäiväisissä reiteissä jokaisen yöpymispaikan pitää olla `scoring.nearWaterM` (200 m) päässä vesistöstä. Ehto viedään myös reittien kokoajaan (`nearWater`). Päiväretkillä vähintään `search.dayTripNearWaterShare` reitistä kulkee vesistön lähellä.
- **Julkinen liikenne** -suodatin on piilotettu, kunnes pysäkkiaineisto on tuotu (ks. avoimet kysymykset).

**Karttanäkymä**: pohjakartta on tummaksi väritetty MML:n taustakartta kaikissa kartoissa, myös vaaleilla sivuilla (vaalea kokeiltiin 9.12.2026 ja palautettiin tummaksi samana päivänä; MML:n omat värit saa osoitteesta `/api/map/style?theme=light`). Pienillä zoomeilla näkyvät vain merkityt reitit ja kansallispuistot, yöpymispaikat zoomista `map.overnightMinZoom` (9) ja muut kohteet zoomista `map.otherMinZoom` (11); klusterit vain siellä, missä kohteita on tiheästi (ks. ”Selkeämpi kartta”). Kategoriat voi kytkeä päälle ja pois. Kohteet haetaan näkyvän kartta-alueen mukaan (bbox-kysely, vektoritiilet tai GeoJSON sivutettuna). Toteutus (vaihe 1, kohta 4): kohteet ja merkityt reitit ovat vektoritiiliä (MVT), jotka PostGIS tuottaa funktioilla `places_tile` ja `routes_tile`. Reittitasolla ovat Lipaksen reitit ja 9.12.2026 alkaen myös OSM:n reittirelaatiot (`osm_routes`) samalla oranssilla tyylillä, nimet viivan vieressä zoomista `map.routeLabelsMinZoom`. Klusterointi tehdään tiilessä palvelimella zoomiin `map.clusterMaxZoom` asti (DBSCAN: vähintään `map.clusterMinPoints` kohdetta `map.clusterRadiusPx` säteellä), kansallispuistot ovat oma tiilensä (`parks_tile`), ja kategoriasuodatus kuuluu tiilen osoitteeseen. MML:n taustakartan tyyli muutetaan palvelimella tummaksi. Tiilet ja fontit haetaan omien reittien kautta, joten API-avain ei näy selaimelle. Kaikki karttaresurssit ovat CDN-välimuistissa vuorokauden.

## Tekoälytoiminnot

Tekoälyä käytetään neljään asiaan. Jokainen kutsu tehdään palvelimelta (API-avain ei koskaan selaimeen), tuloste on JSON-skeemaan sidottu ja validoidaan (esim. Zod), ja kehotteet ovat omissa tiedostoissaan `lib/ai/prompts/`.

### Palveluntarjoaja ja mallit

Tekoälyn palveluntarjoaja on vaihdettavissa ympäristömuuttujalla `AI_PROVIDER` (`openai` tai `anthropic`, oletus `openai`). Sovelluskoodi ei kutsu kummankaan SDK:ta suoraan, vaan yhteistä rajapintaa (`lib/ai/`), jolla on adapteri kummallekin palveluntarjoajalle. Rajapinta antaa rakenteisen JSON-tulosteen (OpenAI: Structured Outputs, Anthropic: tool use / JSON-skeema). Tuloste validoidaan samalla Zod-skeemalla palveluntarjoajasta riippumatta. Kehotteet ovat palveluntarjoajasta riippumattomia.

Toiminnot käyttävät kahta mallitasoa:

- **`fast`**: halpa ja nopea malli. Käytössä hakulauseen tulkinnassa, moderoinnissa ja reittikuvauksissa.
- **`smart`**: parempi malli. Käytössä varustelistassa.

Mallinimet ovat konfiguraatiossa (`config/ai.ts`, säädettävät arvot samassa paikassa kuin muutkin konfiguraatiot), ei koodissa. Ympäristömuuttujat `AI_MODEL_FAST` ja `AI_MODEL_SMART` voivat ohittaa ne. Oletusmallit (tarkistettu 7.12.2026 palveluntarjoajien mallilistoista):

| Palveluntarjoaja | API-avain | `fast` | `smart` |
|---|---|---|---|
| `openai` (oletus) | `OPENAI_API_KEY` | `gpt-6-luna` | `gpt-6.2-sol` |
| `anthropic` | `ANTHROPIC_API_KEY` | `claude-haiku-5-5` | `claude-sonnet-5-5` |

Mallien nimet ja elinkaaret muuttuvat. Jos konfiguroitu malli on poistumassa käytöstä tai sitä ei löydy, pysähdy ja kysy (ks. Toimintatapa, kohta 3). Kulujen seurannassa (admin) kirjataan palveluntarjoaja ja malli jokaiselle kutsulle.

| Toiminto | Mallitaso | Milloin | Välimuisti |
|---|---|---|---|
| Hakulauseen tulkinta | `fast` | Jokainen vapaatekstihaku | Sama teksti 24 h |
| Reittikuvaus | `fast` | Kun reitti luodaan tai sen data muuttuu | Tallennetaan `routes.ai_description`, uusitaan vain jos `ai_description_hash` muuttuu |
| Varustelista | `smart` | Käyttäjän pyynnöstä | Sama `inputs_hash` 7 vrk |
| Moderointi | `fast` | Käyttäjän kuva tai teksti (vaihe 2) | Ei |

Välimuistiavaimiin (`ai_description_hash`, `inputs_hash`) sisältyy palveluntarjoaja ja malli, jotta mallin vaihto ei palauta vanhan mallin tuloksia.

### Varustelista

Tekoäly tekee koko listan. Laadun varmistavat pakolliset kategoriat kehotteessa ja automaattinen testisarja.

**Syötteet** (lomake reittisivun ”Tee varustelista” -napin takana):

- reitin tiedot: kesto, etapit, yöpymistavat per yö, maasto, vesipisteet, sesonki, suojelualueen säännöt (esim. tulentekokielto)
- sää: lähtöpäivä, ja jos se on 10 vrk:n sisällä, Ilmatieteen laitoksen ennuste reitin keskipisteelle. Muuten kuukauden tyypillinen sää (oma taulukko kuukausi × alue: Etelä-, Keski- ja Pohjois-Suomi, Lappi)
- ryhmä: aikuisten ja lasten määrä, koira
- kokemustaso: ensikertalainen / jonkin verran / kokenut
- omat varusteet: kirjautuneelta profiilista (vaihe 2), muuten ei käytössä

**Pakolliset kategoriat kehotteessa** (malli käsittelee jokaisen ja perustelee, jos jättää pois): yöpyminen, vaatetus kerroksittain, valaistus, vesi ja sen puhdistus, ruoka ja keittiö, ensiapu, navigointi (kartta, kompassi, offline-kartta), lämpö ja tulenteko, hätäyhteydet (112 Suomi -sovellus, varavirta), hygienia ja jätteet, lasten ja koiran tarpeet.

**Tuloste**:

- tiivis tarkistuslista kategorioittain (noin 25–35 riviä 2 yön retkelle, päiväretkelle vähemmän): nimi, määrä, painoarvio (g), lyhyt perustelu, vakiotyyppi (`item_key`) ja tärkeys kolmella tasolla: Välttämätön (vain todella välttämättömät), Suositeltava ja Valinnainen (piilossa avattavan osion takana, ei mukana painoissa). Varateltta laavu-, kota- tai tupayöllä on Valinnainen.
- yhteiset varusteet (suoja, keitin, kattila, ensiapu) kerran porukkaa kohden
- kokonaispaino ja jako ryhmän jäsenille (henkilö 1, 2… kuka kantaa teltan, keittimen jne.)
- 3–5 reittikohtaista vinkkiä (esim. ”Etappi 2:lla ei vesipistettä 14 km:iin”)

**Käyttöliittymä**: rastit tallentuvat selaimeen (localStorage, try/catch) ja kirjautuneella tietokantaan. PDF-tulostus (tulostettava CSS-näkymä) ja jaettava linkki `share_token`-avaimella. Listan alla aina teksti: ”Tekoälyn ehdotus – tarkista itse sää ja reitin olosuhteet.”

**Käyttöraja**: 5 listaa / vrk / IP ilman tiliä, 20 kirjautuneena (konfiguroitava).

**Testisarja** (`tests/gear-scenarios`): noin 20 skenaariota, esim. ”marraskuu, 2 yötä, laavu, ensikertalainen”, ”heinäkuu, perhe, 2 lasta, päiväretki”, ”maaliskuu, Lappi, autiotupa, hiihto”. Jokaiselle odotetut välttämättömät varusteet (esim. otsalamppu, vedenpuhdistus, lumilapio). Testi ajetaan aina, kun kehotetta muutetaan, ja se epäonnistuu, jos välttämätön varuste puuttuu tai on vain valinnainen.

### Reittikuvaus

Kuvaus kirjoitetaan vain reitin omasta datasta: pituus, etapit, yöpymispaikkojen nimet, vesistöt, maasto, suojelualueet. Kehote kieltää keksimästä yksityiskohtia, joita datassa ei ole. Kuvaukseen merkintä ”Tekoälyn kirjoittama kuvaus reitin tiedoista”. Pituus 80–150 sanaa.

## Käyttäjät, moderointi ja admin

Kaikki toimii ilman kirjautumista paitsi tallentaminen ja käyttäjäsisältö. Kirjautuminen Googlella tai Applella tulee vaiheessa 2. Apple vaatii Apple Developer -tilin (noin 99 $/v), joten sen voi lisätä vasta julkaisun lähellä.

| Toiminto | Ilman tiliä | Kirjautuneena |
|---|---|---|
| Kartta, haku, reitti- ja kohdesivut | Kyllä | Kyllä |
| Varustelista | Kyllä, 5 / vrk | Kyllä, 20 / vrk, omat varusteet huomioidaan |
| Suosikit ja retkisuunnitelmat | Ei | Kyllä |
| Arviot ja ”Kuljin tämän” | Ei | Kyllä |
| Kuvien lataus | Ei | Kyllä |
| Kuntoilmoitukset (laavu purettu, polttopuut loppu, suljettu) | Ei | Kyllä |

**Kuntoilmoitus** näkyy kohteen sivulla ja kartalla varoitusmerkkinä. Se vanhenee 60 päivässä, ellei toinen käyttäjä vahvista sitä.

**Moderointi**: jokainen kuva ja teksti menee ensin tekoälyn esitarkistukseen (`fast`-malli), joka palauttaa `approve` / `reject` / `review`. Hyväksytty julkaistaan heti, epäselvä menee admin-jonoon, ja hylätystä kerrotaan käyttäjälle. Jokaisessa käyttäjäsisällössä on ”Ilmoita”-nappi, ja kolme ilmoitusta piilottaa sisällön automaattisesti jonoon.

**Admin-näkymä** (`/admin`, vain `role=admin`):

- moderointijono: hyväksy / hylkää / poista
- tuontiajojen tila (`import_runs`) ja tietokannan koko
- `app_config`-arvojen muokkaus: painot, vaikeusrajat, käyttörajat
- reitin merkitseminen ”Toimituksen valinnaksi” (`curated`) ja kuvauksen käsin muokkaus
- tekoälykulujen seuranta: kutsut ja tokenit per toiminto, palveluntarjoaja, malli ja päivä

## Sivut ja ulkoasu

Tyyli on tumma ja retkeilyhenkinen: yömetsän sävyt, koivunvalkoinen teksti, nuotion oranssi korostuksena, revontulten vihreä toisena korostuksena ja kulmikkaat muodot (ei pyöristettyjä kulmia). Etusivu yhdistää ison hakukentän, kartan ja nostot. Pohjana on etusivun luonnos (Claude-artefakti ”Finhike.fi – etusivu”). Tumma teema ja Archivo Expanded -otsikot korvasivat alkuperäisen vaalean teeman ja Fraunces-fontin (päätös 7.12.2026). 9.12.2026: tumma brändi, vaaleat käyttösivut, jotta sivusto on luettava maastossa puhelimella. Tumma: valikko, alatunniste, etusivun hero, etusivun kuvaosiot, ”Minne seuraavaksi?” ja /kartta-sivun sivupalkki. Vaalea (lämmin luonnonvalkoinen): /suunnittele, reittisivut, kohdesivut, varustelista, /opas (paitsi kuvahero), /tietoa, Tulossa pian -sivut sekä etusivun esimerkki-, kartta-, ”Ensimmäinen retki?”- ja paikkalistaosiot. Teema on kiinteä: ei teemavalitsinta eikä prefers-color-scheme-tunnistusta. Koristeet: ei korkeuskäyriä; revontulihehku vain valikossa ja ”Minne seuraavaksi?” -osiossa; ei muita liukuvärejä taustoina (kuvien päällä tekstin takana oleva tummennus sallitaan).

**Visuaalinen pohja** (CSS-muuttujina `app/globals.css`: `:root, .theme-dark` ja `.theme-light`; Tailwind-luokat `bg-night`, `text-snow` jne. viittaavat niihin, joten sama komponentti vaihtaa teemaa sen mukaan, kummassa luokassa se on). Vaalean teeman arvot: tausta #F4F1EA, pinnat #FBF9F4 (aktiivinen #FFFFFF), teksti #1A211D, toissijainen #5A645D, kuvatekstit #636C65, viivat #DDD8CC, kenttien reunat #7E857F, oranssi painike #E8823A tummalla tekstillä, oranssi teksti, linkit ja kohdistus `accent` #A84F16 (ehdotettu #B4561A oli 4,3:1 taustaa vasten, siksi tummempi: 4,9:1 / 5,3:1). Tumman teeman arvot:

| Token | Arvo | Käyttö |
|---|---|---|
| `night` | #0A0F0D | Sivun tausta |
| `forest` / `canopy` | #0E1512 / #141C18 | Paneelit ja kortit / aktiivinen pinta |
| `line` / `line-strong` | #28332C / #3A473F | Reunat ja erottimet / painikkeiden reunat |
| `snow` | #EEF1EC | Leipäteksti, vaaleat painikkeet |
| `mist` / `stone` | #B3BDB6 / #7F8B83 | Toissijainen teksti / kuvatekstit |
| `ember` | #E8823A | Painikkeiden täyttö, valittu kohde ja reitit kartalla |
| `accent` | #E8823A (vaalealla #A84F16) | Oranssi teksti, linkit ja kohdistusreunus |
| `ink` | #0A0F0D (vaalealla #1A211D) | Teksti oranssin päällä |
| `aurora` | #8FE3C8 | Yläotsikot, merkit |
| `lichen` | #C3D1B0 | Laavut ja kodat kartalla |
| `lake` | #5BA8E8 | Vesipisteet |
| Otsikkofontti | Archivo Expanded (Google Fonts, leveysakseli 125 %) | Isot kirjaimet, leveä ja jykevä |
| Leipäteksti | Inter | Selkeä |

Karttaikonit ovat omia yksinkertaisia, kulmikkaita SVG-symboleja neliön muotoisessa merkissä (`lib/map/category-icons.ts`): laavu, kota, autiotupa, varaustupa, nuotio, teltta, näköalapaikka, P, WC, vesi. Kartalla merkit ovat luonnonvalkoisia (yöpymispaikat #F4F1EA, taukopaikat ja palvelut himmeämpiä) tummalla kuvakkeella, valittu kohde isompi ja oranssi. Klusterit ovat pyöreitä: tumma täyttö, ohut luonnonvalkoinen reuna, luku enintään ”99+”. Sivun käyttöliittymässä (listat, kortit) sama kuvake näkyy sivun teeman väreillä. Vaikeustaso näytetään sivuston omalla merkillä, 1–3 nousevaa pientä palkkia (`components/difficulty-mark.tsx`), aina tekstin kanssa; liikennevalovärit poistettiin kaikkialta 9.12.2026. Saavutettavuus WCAG AA -tasolla.

**Sivut**:

| Sivu | Polku | Sisältö | Vaihe |
|---|---|---|---|
| Etusivu | `/` | Iso tekoälyhaku omalla retkikuvalla (vie sivulle `/suunnittele`), kolme ruksia, reittien määrä lauseena, esimerkkisuunnitelma oikealla reitillä ja varustelistalla, polkukuva, ”Laavut ja tuvat kartalla”, ”Ensimmäinen retki?” -oppaat, ”Retkeile Suomessa” -paikkalista ja ”Minne seuraavaksi?”. Nostot (”Suosituimmat”, ”Helpot ensimmäiset yöretket”) myöhemmin | 1 |
| Suunnittele retki | `/suunnittele` | Kuvabanneri ja otsikko ”Minne lähdet?”, yksirivinen hakukenttä ja ”Suunnittele retki” -painike, esimerkkichipit, suodattimet pudotusvalikkoina, ennen hakua kolme valmista suunnitelmaa, haun jälkeen suunnitelmat listana ja vieressä kartta | 1 |
| Kartta | `/kartta` | Koko näytön tumma kartta, tasonapit kartan yläreunassa, vaalea sivupaneeli (puhelimella alhaalta vedettävä paneeli): paikan haku, ”Tällä alueella N yöpymispaikkaa” -lista, kohdekortti ”Suunnittele retki tänne” | 1 |
| Reittisivu | `/reitit/[slug]` | Kuvagalleria → pisteet ja luotettavuusmerkki → avaintiedot (km, päivät, vaikeus, nousu) → kartta ja korkeusprofiili → päiväetapit yöpymispaikkoineen → kuvaus → kuntoilmoitukset → arviot → iso ”Tee varustelista” -nappi. GPX-lataus | 1 |
| Kohdesivu | `/kohteet/[id]` | Kuvat, tyyppi, varusteet (polttopuut, WC, kapasiteetti), lähin pysäköinti, reitit jotka kulkevat ohi, kuntoilmoitukset, lähdemaininta | 1 |
| Varustelista | `/varustelista/[id]` | Rastitettava lista, painot, jako, PDF, jakolinkki | 1 |
| Aloittelijan opas | `/opas` | Jokamiehenoikeudet, tulenteko ja metsäpalovaroitus, autiotupaetiketti, varustelistan perusteet, turvallisuus (112 Suomi) | 1 |
| Tietoa ja lähteet | `/tietoa` | Palvelun kuvaus, datalähteet ja lisenssit, miten pisteet lasketaan | 1 |
| Omat retket ja profiili | `/omat` | Suosikit, suunnitelmat, omat varusteet, kokemustaso, tilin poisto. Vaiheessa 1 ”Tulossa pian” -sivu, samoin `/kirjaudu` ja `/yhteistyo` | 2 |
| Admin | `/admin` | Ks. edellinen osio | 2 |
| Tietosuoja, evästeet, käyttöehdot | `/tietosuoja`, `/kayttoehdot` | Ks. juridiikka | Ennen julkaisua |

SEO: jokaiselle reitille ja kohteelle oma sivu, otsikko ja kuvaus datasta, Open Graph -kuva ja schema.org-merkinnät. Toteutus: ks. ”Viesti ja hakukoneoptimointi” alla. Reittikohtainen karttakuva jakokuvaksi tulee myöhemmin; nyt kaikilla sivuilla on sama jakokuva.

**Reittisivun toteutus (vaihe 1 kohta 7, 8.12.2026)**:

- Data tulee yhdellä kutsulla funktiosta `public.route_details` (välimuisti tunti per reitti ja tahti). Hakusuodattimet kulkevat reittisivulle URL:ssa: keston mukaan lasketaan virallisen reitin päivät ja vaikeus samoin kuin hakutuloksissa, ja paluulinkki vie samoihin tuloksiin.
- **Päivä päivältä**: kootuilla reiteillä etapit (km, nousu, vaikeus, lähtö, yöpymispaikka linkkinä kohdesivulle, vapaan telttailun kohdalla koordinaatit). Virallisilla reiteillä ei ole etappeja: sivu näyttää keskimääräisen päivämatkan, lähtöpaikan pysäköinnin ja yöpymispaikat reitin varrella kilometreineen.
- **Alue**: ensimmäinen suojelualue, jonka läpi reitti kulkee, ja kunta (virallisilla Lipaksen kunta, kootuilla lähtöpistettä lähimmän kunnan sisältävän kohteen kunta).
- **Korkeusprofiili**: reitti näytteistetään `routePage.profileStepM` välein (enintään `profileMaxPoints` pistettä). Jokainen näyte saa lähimmän reititysverkon kaaren korkeuden (`path_edges.elevation_m`, alle `scoring.officialRouteEdgeMatchM`). Pystyakseli on vähintään `profileMinSpanM`, jotta tasaiset reitit näyttävät tasaisilta.
- **Tekoälykuvaus**: `fast`-malli, syötteenä vain reitin data (etapit, kohteet, osuudet, suojelualueet ja Lipaksen kuvaus). Kuvaus tallennetaan `routes.ai_description`-kenttään ja uusitaan vain, kun `ai_description_hash` muuttuu (data, kehote, palveluntarjoaja tai malli). Kuvauksia kirjoitetaan enintään `rateLimits.routeDescriptionsPerDay` vuorokaudessa (suoja indeksoijia vastaan). Virallisille reiteille ei anneta päiviä, vaikeutta eikä sesonkia, koska niitä voi kulkea omaan tahtiin.
- **GPX**: `/reitit/[slug]/gpx` palauttaa reitin raitana ja yöpymispaikat reittipisteinä (GPX 1.1, ilman korkeuksia).
- Koottuja reittejä ei indeksoida (`noindex`), koska ne vanhenevat.

**Varustelistan toteutus (vaihe 1 kohta 8, 9.12.2026)**:

- **Lomake** aukeaa reittisivun ”Tee varustelista” -napista: lähtöpäivä, aikuiset, lapset, koira ja kokemustaso. Ruokasuunnitelma ja ruokavaliokenttä poistettiin 9.12.2026 (ks. avoimet kysymykset). Reitin tahti (virallisten reittien päivät) tulee hausta samoin kuin reittisivulla.
- **Sää**: jos lähtö on `gearList.forecastDays` (10) päivän sisällä, Ilmatieteen laitoksen avoimen datan ennuste (`fmi::forecast::edited::weather::scandinavia::point::simple`) reitin rajauslaatikon keskipisteelle. Ennuste tiivistetään retkipäiville: alin ja ylin lämpötila, sade ja suurin tuuli (välimuisti tunti). Kuukauden tyypillinen sää annetaan aina (päivän pituus, lumi): `config/typical-weather.ts`, kuukausi × alue (Etelä-Suomi, Länsi- ja Keski-Suomi, Itä-Suomi, Pohjois-Suomi, Lappi). Arvot on laskettu 9.12.2026 Ilmatieteen laitoksen avoimen datan vuorokausihavainnoista 1991–2020 (`fmi::observations::weather::daily::simple`) asemilta Helsinki-Vantaa 100968, Jyväskylän lentoasema 137208, Oulun lentoasema 101786, Sodankylä Tähtelä 101932 ja (8.12.2026 lisätty) Joensuun lentoasema 101608: keskimääräinen vuorokauden ylin ja alin lämpötila, keskimääräinen kuukausisade (Jyväskylässä 23, Oulussa 9–10 ja Joensuussa 9 täyttä vuotta, muilla 30), lumi = osuus päivistä, joina lunta ≥ 1 cm (”yleensä” ≥ 50 %, ”voi olla” ≥ 10 %), ja päivän pituus laskettuna kuun 15. päivälle. Alue valitaan reitin keskipisteen mukaan: Lappi ja muut leveyspiirin mukaan (`gearList.regionMinLat`), Itä-Suomi pituuspiirin ja leveyspiirivälin mukaan (`gearList.regionEast`: itä 27,5°, 61,8–64,3° pohjoista). Korjaus 8.12.2026: Kolin esimerkkireitti näkyi aiemmin alueella ”Keski-Suomi” (Jyväskylän säällä), vaikka Koli on Pohjois-Karjalassa. Nyt se on Itä-Suomi. Keskialueen nimi on ”Länsi- ja Keski-Suomi”, koska siihen kuuluu myös Vaasan seutu. Jo tallennetut listat pitävät alueensa (ne ovat tilannekuvia). Etusivun esimerkkilista tehtiin uudelleen; muut tallennetut listat (Oulun seudun reitit) ovat oikein Pohjois-Suomessa. Jos ennustetta ei saada, lista tehdään tyypillisellä säällä ja sivulla on siitä maininta.
- **Tekoäly**: `smart`-malli matalalla päättelytasolla (`gearList.reasoningEffort` = low), tuloste striimataan. Kehote `lib/ai/prompts/gear-list.ts`. Jokaisella varusteella on vakiotyyppi (`item_key`) `gear_items`-taulun sanastosta (74 tyyppiä + `other`) ja tärkeys (essential / recommended / optional). Rivimäärän tavoite on `gearList.itemsOvernight` (25–35) tai päiväretkellä `gearList.itemsDayTrip` (15–25). Lasten ja koiran tarpeet ovat omat kategoriansa. Varusteet jaetaan kantajille (aikuinen 1, 2…, lapset kevyesti, koira omat tavaransa). Kokonaispaino ja henkilökohtaiset painot lasketaan palvelimella. Päällä pidettäviä vaatteita ja valinnaisia varusteita ei lasketa repun painoon.
- **Välimuisti ja tallennus**: `gear_lists.inputs_hash` = reitti, sää, ryhmä, kokemustaso, kehotteen versio, palveluntarjoaja ja malli. Sama tiiviste `aiCache.gearListDays` (7) vuorokauden sisällä palauttaa tallennetun listan ilman tekoälykutsua eikä kuluta käyttörajaa.
- **Jakolinkki** `/varustelista/[share_token]` (ei indeksoida). Rastit tallentuvat selaimeen. PDF on selaimen tulostusnäkymä (tulostustyyli: musta teksti valkoisella, ei navigaatiota).
- **Käyttöraja**: `rateLimits.gearListsPerDayAnonymous` (5) IP-tiivistettä kohden vuorokaudessa, vain oikeat tekoälykutsut.
- **Kesto ja eteneminen**: rajapinta `/api/varustelista` palauttaa NDJSON-virran: lomake näyttää kirjoitettujen varusteiden määrän ja kuluneen ajan, ja valmis lista avautuu jakolinkkiin. Yksi lista vie noin 20–30 s (päiväretki) tai 40–50 s (yön yli): noin 2 000 tulostetokenia, kun vaihe 1:n ensimmäinen versio vei 2–3 min. Nopeus tulee matalasta päättelytasosta, tiiviimmästä listasta, lyhyistä JSON-kentistä (n, k, q…, palvelin muuntaa) ja siitä, että kantajat jaetaan palvelimella eikä tekoälyn tulosteessa (`shared`-lippu: yhteiset tasaisesti aikuisille, henkilökohtaiset kullekin, lapsille vain alle `gearList.childCarryMaxItemG` painavat). Reitin `maxDuration` on 300 s.
- **Kumppanituotteet**: jos `item_key`lle on aktiivinen ja voimassa oleva tuote (`partner_products`), se näkyy varusteen alla pienenä korttina merkinnällä ”Kaupallinen yhteistyö” (`rel="sponsored"`, ei tulosteessa). Tuotteet haetaan vasta listaa näytettäessä (välimuisti minuutteja), joten tekoäly ei näe niitä listaa tehdessään. Linkki kulkee `/api/kumppani/[id]` kautta: `partner_click()` kasvattaa tuotteen päiväkohtaista laskuria (`partner_clicks`, ei henkilötietoja) ja ohjaa kumppanin osoitteeseen. Kehityskannassa on yksi testituote (otsalamppu, example.com), tuotannossa ei yhtään.
- **Testisarja**: `npm run test:gear [skenaario…]` (`tests/gear-scenarios/`), 20 skenaariota. Jokaisessa tarkistetaan skenaarion omat välttämättömät varusteet sekä yhteiset: ensiapu, puhelin, 112 Suomi -sovellus ja kartta; yön yli retkillä makuupussi, alusta, varavirta, vedenpuhdistus ja otsalamppu, paitsi yöttömänä aikana. Vaaditut varusteet eivät saa olla vain valinnaisia. Lisäksi tarkistetaan rivimäärä (esim. 2 yötä 22–38, lapset ja koira +4), välttämättömien osuus (enintään 20 ja 65 %), yhteiset varusteet (ensiapupakkaus ja keitin kerran, kun ryhmässä on enintään 4), varateltan tärkeys pelkillä laavu- ja tupaöillä (valinnainen), pakolliset kategoriat, lasten ja koiran kategoriat ryhmän mukaan ja vinkkien määrä. Testi kutsuu oikeaa mallia, joten ajo maksaa noin 20 `smart`-kutsua.

**Navigaatio, oppaat ja tietoa-sivu (vaihe 1 kohta 9, 8.12.2026)**:

- **Leveys**: kaikki sivut käyttävät `page-wrap`-apuluokkaa (`app/globals.css`): reunaväli 20 px puhelimella, 32 px tabletilla ja 48 px leveillä näytöillä, sisältö enintään 1 792 px. Logo on vasemmassa reunassa ja valikko oikealla.
- **Valikko** (`components/nav/main-nav.tsx`): työpöydällä logo, Kartta, Oppaat ▾, Lajit ▾ ja oikealla Omat retket, Kirjaudu ja oranssi ”Suunnittele retki” -painike (`/suunnittele`, korvasi Retket-kohdan 9.12.2026). Puhelimella (alle 1024 px) yläreunassa logo ja Kirjaudu, alapalkissa Suunnittele, Kartta, Oppaat ja Omat (kulmikkaat SVG-kuvakkeet). Alapalkin Oppaat-välilehti avaa alapalkin yläpuolelle listan, jossa ovat osiot Oppaat (aiheet linkkeinä `/opas`-sivun osioihin) ja Lajit. Lista sulkeutuu linkistä, Escapesta ja muualle napauttamalla. `/opas`-sivun yläosan sisällysluettelo poistettiin 8.12.2026: navigointi hoituu valikosta. Sivuilla, joiden yläosassa on kuva (etusivun hero, `/suunnittele`-banneri ja `/opas`-sivun yläkuva, merkitty `data-nav-overlay`), valikko on läpinäkyvä kuvan päällä: ei taustaa eikä alaviivaa, logo ja linkit valkoisina kevyellä tekstivarjolla, ”Suunnittele retki” oranssina ja Kirjaudu valkoisella reunalla, kuvan yläreunassa kevyt tumma liukuväri (120 px). Kun kuva on vieritetty valikon alle, valikko muuttuu pehmeästi kiinteäksi tummaksi palkiksi (`components/nav/header-scroll-state.tsx`, tyylit `app/globals.css`, 9.12.2026). Valikon aiheet ja lajit ovat tiedostossa `config/navigation.ts`. Lajin lisääminen on yksi rivi `sports`-taulukkoon, ja siihen asti Lajit-valikossa lukee ”Uusia lajeja tulossa pian”.
- **Tulossa pian**: `/omat`, `/kirjaudu`, `/yhteistyo`, `/tietosuoja` ja `/kayttoehdot` näyttävät yhteisen ”Tulossa pian” -sivun (`components/pages/coming-soon.tsx`, ei indeksoida).
- **Alatunniste**: Tietoa palvelusta, Miten pisteet lasketaan, Lähteet ja lisenssit, Yhteistyö, Tietosuoja, Käyttöehdot. Datalähteiden maininnat säilyvät.
- **Opas** `/opas`: viisi aihetta ja turvallisuus (112 Suomi, reitti-ilmoitus, sää- ja metsäpalovaroitukset) omina osioinaan. Lähteet ovat virallisia tahoja (Metsähallitus/luontoon.fi, ympäristöministeriö, Hätäkeskuslaitos, Ilmatieteen laitos, Finlex), ja linkit tarkistettiin 8.12.2026 (`guideCheckedDate`).
- **Tietoa** `/tietoa`: palvelun kuvaus, datalähteet ja lisenssit taulukkona sekä selkokielinen selitys pisteistä ja vaikeudesta. Painot ja raja-arvot luetaan asetuksista (`getCachedAppConfig`), joten teksti pysyy oikeana, kun asetuksia muutetaan.
- **Etusivu** hakukentän ja suodattimet-painikkeen alla kolme kohtaa oranssilla ruksilla (”Reitti päivämatkoina”, ”Yöpaikka joka yölle”, ”Varustelista säähän ja porukkaan”, puhelimella allekkain), sitten lause ”1 553 merkittyä reittiä koko Suomesta.”, luku virallisten reittien määrästä tietokannasta (`lib/routes/count.ts`, välimuisti tunteja; koottuja reittejä ei lasketa, koska ne vanhenevat), esimerkkisuunnitelma (ks. alla), polkukuva, ”Laavut ja tuvat kartalla” -kartta (otsikko yläpuolella, kartta sisällön levyinen, oranssi ”Avaa koko kartta”) (`components/map/nearby-map.tsx`, MapLibre latautuu vasta, kun kartta on lähellä näkyvää aluetta). Kartta näyttää laavut, kodat, autio- ja varaustuvat sekä reitit. Aluksi näkyy koko Suomi (`map.finlandBounds`). ”Näytä lähelläni” -napista tai valmiiksi annetulla sijaintiluvalla kartta siirtyy käyttäjän kohdalle (`map.nearbyZoom`). Linkki vie täyteen karttaan. Lopuksi ”Ensimmäinen retki?”: vasemmalla nuotiokuva samankorkuisena (`nuotio-liekit`, vain liekit), oikealla ohuin viivoin erotetut linkit opas-sivun osioihin Ensimmäinen yö metsässä, Tulenteko ja metsäpalovaroitus ja Jokamiehenoikeudet (`firstTripTopics`, `config/navigation.ts`).

**Viesti ja hakukoneoptimointi (8.12.2026, tarkennettu samana päivänä: ihmisen ääni ja omat kuvat)**:

- **Tavoite**: sivusto näyttää suomalaisen retkeilijän tekemältä palvelulta, ei tekoälyn tekemältä pohjalta.
- **Tekstit**: lyhyitä ja konkreettisia lauseita kuin kaverille puhuisi. Ei markkinointifraaseja (”räätälöity”, ”toteutukseen”, ”saumaton”) eikä ”ei X vaan Y” -rakenteita. ”Tehty sinulle” esiintyy vain etusivun pääotsikossa ”Retki, joka on tehty sinulle.” Ingressi: ”Kerro mihin ja kuinka pitkäksi aikaa. Me etsimme reitin, yöpaikat ja sen, mitä reppuun pakataan.” Sanaa ”automaattisesti” ei toisteta: kootut reitit ovat ”Finhiken kokoama reitti”, reittisivun painike on ”Tee varustelista” ja koontipäivä ”Koottu {päivä}”. Kaikki sivut (etusivu, haku, reitti, kohde, opas, tietoa, Tulossa pian) käytiin läpi samalla periaatteella.
- **Rakenne**: ei pieniä yläotsikoita isojen otsikoiden yläpuolella. Kohde- ja reittisivun luokka, kunta ja luotettavuusmerkki näkyvät otsikon alla tavallisena tekstinä, ja varustelistasivun otsikko on ”Varustelista: {reitti}”. Isot kirjaimet vain sivujen pääotsikoissa (h1). Pienet kenttä- ja ryhmäotsikot käyttävät `label-sm`-tyyliä. Korteissa ja paneeleissa ei ole reunaviivoja (syöttökentissä ja toissijaisissa painikkeissa on). Valittu hakutulos näkyy oranssina reunapalkkina. Osiot vuorottelevat: iso kuva, tiivis tekstiosio ja kartta, eivätkä kaikki ole keskitettyjä.
- **Kuvat** (`config/photos.ts`, `components/photo.tsx`): ylläpitäjän omia retkikuvia. Alkuperäiset ovat kansiossa `kuvat/` (ei versionhallinnassa). `npx tsx scripts/images/optimize.ts` rajaa ne (laaja kuva työpöydälle, korkea puhelimelle, opas 3:2 tai koko kuva; `straighten` suoristaa vinon horisontin ja rajaa kulmat, `region` rajaa kuvan osaan), tekee AVIF- ja WebP-versiot useassa leveydessä kansioon `public/kuvat/` ja poistaa kaikki metatiedot (EXIF, GPS, XMP, IPTC; tarkistettu). `<picture>` valitsee rajauksen ja koon. Hero-kuvat (etusivu ja opas) esiladataan (`fetchpriority=high`, AVIF-laatu 42, koska se on tumman liukuvärin alla), muut latautuvat laiskasti. Kuvissa ei ole häivytyksiä, sumennuksia, vinjettejä eikä värisuodattimia: terävät reunat, suorat kulmat ja alkuperäiset värit (myös oppaassa). Etusivun polkukuva on koko näytön levyinen ilman taustakaistaa ja siirtymiä, tasaisesti tummennettu (night 50 %, ei liukuväriä) ja otsikko ”Polku on jo valmiina.” + ”Sinun tarvitsee vain lähteä.” isona keskellä kuvaa (9.12.2026; kontrasti tekstin alta 95. persentiili ≥ 5,0:1). Alla oleva kulmalaikkukuvaus koski aiempaa versiota. Niissä on oikea h2-otsikko vasemmassa alakulmassa (samankokoinen molemmissa, enintään kaksi riviä työpöydällä, tekstialue 50 % kuvan leveydestä; ”Polku on jo valmiina.” + ”Sinun tarvitsee vain lähteä.” 18–20 px medium; ”Reppu painaa vähemmän, kun tietää mitä siihen kuuluu.”, `home.breaks`) ja kevyt text-shadow. Tummennus on vain tekstin takana: pehmeäreunainen laikku vasemmassa alakulmassa, md+ 35 % leveydestä ja 40 % korkeudesta (puhelimella 92 % × 52 %, koska teksti vie lähes koko leveyden). Talvikuvan horisontti oli 4,8° vinossa; se on suoristettu ja reunat rajattu (rajaus 3866 × 1657). Kontrasti mitattu kuvakaappauksista tekstin alta (95. persentiili): työpöydällä 8,9–13,2:1, puhelimella 7,7–10,4:1. Opas-sivun hero on nuotiokuvasta (IMG_0411, 4284 × 5712) rajattu vaakakaistale, jossa näkyvät vain liekit ja palavat halot (työpöytä 4284 × 1205, puhelin 2890 × 2513), korkeus 50svh (puhelimella 40svh) ja tumma liukuväri vasemmalla tekstin takana; kontrasti 9,9–14,1:1. Revontulihehku poistettiin oppaasta. Alt-tekstit ovat suomeksi (`messages/fi.json`, `photos`).

  | Kuva | Alkuperäinen | Paikka |
  |---|---|---|
  | ruska-jarvi | IMG_2539 | Etusivun hero |
  | tunturipolku-ruska | IMG_2649 | Etusivu, suunnitelmaesimerkin ja kartan välissä |
  | talvinen-tunturi | IMG_0996 | Ei käytössä 9.12.2026 alkaen (oli kartan yläpuolella; poistettiin, ettei kaksi kuvaa ole peräkkäin) |
  | retkeilija-pitkospuilla | IMG_7174 | Opas: Ensimmäinen yö metsässä |
  | kivikkoinen-tunturi | IMG_2628 | Opas: Jokamiehenoikeudet |
  | nuotio-liekit | IMG_0411 (alaosa) | Opas: hero; etusivu: ”Ensimmäinen retki?” |
  | loimulohi-nuotio | IMG_0411 (koko kuva) | Opas: Tulenteko ja metsäpalovaroitus (vaihdetaan myöhemmin toiseen kuvaan); |
  | tykkylumi-auringonlasku | IMG_1004 | Opas: Turvallisuus ja 112 Suomi |
  | vuoret-vuono | IMG_2120 (HEIC 3024 × 4032, muunnettu PNG:ksi `sips`-komennolla, koska sharp ei pura HEVC:tä) | `/suunnittele`: banneri |

  Autiotupaetiketille ja varusteille ei vielä ole kuvaa (`guidePhotos`). IMG_2543 (lähes musta yökuva) ja IMG_2166 (`retkikeitin-pannukakku`, ei käytössä) jäivät pois.
- **Hero**: koko leveyden kuva, hakukenttä sen päällä ja tumma liukuväri vain sen verran, että teksti erottuu. Revontulihehku poistettiin etusivulta ja oppaasta (muilla sivuilla se on yhä).
- **Esimerkki**: etusivu näyttää oikeita paloja palvelusta, ei ikonilaatikoita. `scripts/home/pick-example.ts <slug> <lähtöpäivä>` tallentaa reitin kopion tauluun `featured_examples` (kootut reitit vanhenevat) ja tekee sille oikean varustelistan sovelluksen omalla rajapinnalla. Nyt esimerkkinä on Kolin 2 yön rengasreitti (Ryläys kota – Metsäpirtti vuokratupa, 52 km, keskivaativa, 66 pistettä, lähtö 9.7.2027). Näytettävät kategoriat ovat asetuksissa (`home`).
- **”Esimerkki: kaksi yötä Kolilla”** (otsikko suoristettiin 9.12.2026) (`components/home/example-plan.tsx`, 9.12.2026, korvasi osiot ”Toiveesta reitiksi” ja ”Mitä reppuun?” sekä kirjoitusanimaation): pala oikeaa näkymää, ei kortteja eikä numeroita. Ylhäällä hakukenttä esimerkkihaulla (”Suunnittele retki” vie samaan hakuun), lähtökuukausi ja porukka. Sen alla iso kartta (n. 60 %) ja oikealla reitin nimi, yöt, km, vaikeus, pisteet ja aikajana päivä kerrallaan (lähtöpaikka → km → yöpaikka …, viimeisenä paluu tai reitin loppu; km yöpaikkojen etäisyyksistä). Päivien alla samassa linjassa ”Varustelista tälle retkelle”: viisi varustetta allekkain (`home.exampleGearKeys`, `home.exampleGearRows`), jokaisen alla oranssilla syy listan omasta perustelusta (rivin note) tai yhteisestä varusteesta, sitten reppujen yhteispaino ja linkki koko listaan. Puhelimella hakukenttä, kartta, päivät ja varustelista allekkain.
- **”Retkeile Suomessa”** (`components/home/explore-finland.tsx`, 9.12.2026): kolme saraketta pelkkinä tekstilinkkeinä, puhelimella allekkain. Kansallispuistot: kaikki, joiden alueella on vähintään yksi virallinen reitti (`public.national_parks_with_routes()`, 29 kpl 9.12.2026), linkki vie sivulle `/suunnittele` puiston sisäpiste hakupisteenä ja ajoaika `home.exploreParkDriveTimeMin` (60). Maakunnat: 18 manner-Suomen maakuntaa (`config/regions.ts`, keskipisteet käsin, ajoaika `home.exploreRegionDriveTimeMin` 120, Lappi 180; Ahvenanmaa jätetty pois). Suosituimmat reitit: `home.exploreTopRoutes` (18) parhaiten pisteytettyä virallista retkeily- ja luontopolkua (`home.exploreRouteTypes`), vähintään `home.exploreMinRouteKm` (5) km, ei talvireittejä, yksi per nimi; linkki reittisivulle. Monikäyttöreitit jätettiin pois, koska osa talvipyöräilyreiteistä on datassa merkitty kesäreiteiksi.
- **”Minne seuraavaksi?”**: tumma loppuosio revontulihehkulla, yksi rivi ja oranssi ”Suunnittele retki” -painike sivulle `/suunnittele`.

**Suunnittelusivu ja kartta erikseen (9.12.2026)**:

- **Banneri**: `/suunnittele` alkaa koko leveyden kuvalla (`vuoret-vuono`) sivun yläreunasta valikon alta, korkeus 440 px työpöydällä ja 300 px puhelimella. Otsikko ”Minne lähdet?” ja lyhyt teksti valkoisella vasemmassa alareunassa. Tummennus vain tekstin takana: pehmeä liukuväri vasemmasta alakulmasta (puhelimella alhaalta), muu kuva alkuperäisin värein. Kontrasti tekstin alta mitattuna (95. persentiili): otsikko 7,0–14,3:1, teksti 9,1–14,8:1 (1280 ja 1920 px sekä puhelin).
- **Haku**: bannerin alla yksirivinen hakukenttä, joka kasvaa tekstin mukana, ja samankorkuinen ”Suunnittele retki” -painike. Painike on aina täysin oranssi (myös etusivulla); tyhjällä kentällä painallus siirtää fokuksen kenttään ja näyttää lyhyen ohjeen. Kentän alla esimerkkichipit ”2 yötä Kolilla”, ”Helppo yö Nuuksiossa” ja ”Laavuyö Tampereen lähellä”.
- **Suodattimet** (`components/search/search-filters.tsx`): suodatinlaatikko poistettiin. Työpöydällä yksi rivi pudotusvalikoita: Kesto, Vaikeus, Yöpyminen, Etäisyys, Lisää. Valittu arvo näkyy valikon tekstinä ja valittu valikko on käänteisvärinen; valinnat avautuvat valikon alle. Puhelimella ”Suodattimet”-painike avaa samat valinnat alhaalta nousevaan paneeliin. Sama rivi on etusivun hakukentän alla.
- **Ennen hakua**: kolme valmista suunnitelmaa oikeasta datasta samalla tyylillä kuin etusivun esimerkki: kartta, nimi, yöt, km, vaikeus, päiväjako ja `home.planExampleGearRows` (3) varustetta syineen. Ne ovat `featured_examples`-rivejä (`home.planExampleKeys`: Koli = etusivun esimerkki, Nuuksio `r-a7331586f720` Haukanholman telttailualue 17,5 km helppo, Tampere `r-95f458b767d6` Ammejärven laavu 14,7 km helppo). Kortti avaa reittisivun niin kauan kuin reitti on olemassa, sen jälkeen saman haun.
- **Haun jälkeen**: suunnitelmat listana (n. 60 %), jokaisessa päiväjako (Päivä 1 · km → yöpaikka … viimeisenä paluu tai reitin loppu; `search_route_results` palauttaa `stages`-kentän, migraatio `20261212000001`), vaikeus, yöt, km ja nousu. Oikealla pienempi kartta, joka pysyy näkyvissä vierittäessä ja näyttää vain hiiren alla (tai viimeksi osoitetun / fokusoidun) suunnitelman reitin oranssina yöpaikkoineen, ei kohteita eikä klustereita (`components/search/results-map.tsx`). Puhelimella lista, ja jokaisessa suunnitelmassa pieni reittipiirros (SVG ilman taustakarttaa).
- **Kartta** (`/kartta`): sivupalkin retkihaku ja tuloslista poistettiin. Tilalle paikan haku ”Hae paikkaa, esim. Nuuksio” (MML-geokoodaus, kartta siirtyy paikkaan, `map.searchedPlaceZoom`). Valitulle kohteelle ja haetulle paikalle näytetään painike ”Suunnittele retki tältä alueelta”, joka avaa `/suunnittele`-sivun paikka valmiiksi täytettynä. Reittisivun ”Näytä kartalla” avaa kartan reitin kohdalta.
**Selkeämpi kartta (9.12.2026)**, kaikki sivuston kartat (`lib/map/setup.ts`, `config/map-style.ts`, migraatio `20261212000002_map_clarity.sql`):

- **Zoomaustasot**: koko Suomen ja maakunnan näkymissä vain merkityt reitit ohuina oransseina viivoina (`map.routesMinZoom` 4) ja kansallispuistot himmeinä vihertävinä alueina nimineen (`parks_tile`, MML:n omat puistonimet piilotettu). Yöpymispaikat (laavu, kota, autiotupa, varaustupa, leiripaikka) zoomista 9, muut kohteet zoomista 11. Klusterit vain tiheissä kohdissa, koko kasvaa määrän mukaan, ei ruudukkoa. Nimet merkkien alla zoomista `map.labelsMinZoom` (13).
- **Tumma paletti**: maa #161B18, vesistöt #24333B, tiet ja rajat lämpimän harmaat, paikannimet #E8E4DA, vesistöjen nimet #A9B5BA, kansallispuistot himmeä vihreä #7FA07A (täyttö 9 %) ja nimi #A9BFA3. Turkoosi ja minttu poistettu. Oranssi #E8823A vain reiteille (hieman paksummat), valitulle kohteelle ja painikkeille. Kartan ohjaimet tummalla pohjalla luonnonvalkoisin kuvakkein.
- **Kontrastit** (WCAG AA): paikannimet 13,7:1, vesistöjen nimet vedellä 6,2:1, puistonimet 8,9:1, himmeä kohdemerkki maata vasten 8,0:1, reittiviiva 6,4:1; vaalean paneelin tekstit 4,8–5,5:1.
- **Kartta-sivu**: tasot nappirivinä kartan yläreunassa (Yöpaikat · Tulipaikat · Reitit · Palvelut, oletuksena Yöpaikat ja Reitit; ”Lisää” avaa jokaisen kategorian erikseen; puhelimella rivi vierii sivuttain). Vaalea sivupaneeli: paikan haku ja lista ”Tällä alueella N yöpymispaikkaa” (näkyvän alueen yöpymispaikat lähimmästä kartan keskipisteestä alkaen, enintään `map.listLimit`, päivittyy kartan liikkuessa, `places_in_view`). Liian pienellä zoomilla teksti ”Lähennä karttaa nähdäksesi kohteet” ja kansallispuistoja linkkeinä (`map.suggestedParks`). Rivin päälle vieminen korostaa kohteen oranssilla renkaalla, klikkaus avaa kohdekortin.
- **Kohdekortti** (`place_card`): nimi isolla; nimettömälle ”Tyyppi, kunta” (kunta Lipaksesta tai lähimmältä Lipas-kohteelta `map.municipalityWithinM` säteellä; tarkempaa paikannimiaineistoa ei ole tietokannassa). Tyyppi, reitti (lähin merkitty reitti `map.cardRouteWithinM` sisällä), pysäköinnin etäisyys, lähde. Painikkeet ”Suunnittele retki tänne” ja ”Avaa kohdesivu”.
- **Puhelin**: kartta koko näytöllä, vaalea paneeli alhaalla kolmessa korkeudessa (haku, puolikas, lähes koko näyttö), vedettävissä tai napautettavissa kahvasta.
**Reittikattavuus kansallispuistoissa (9.12.2026)**:

- Metsähallituksen reittejä ei juuri ole Lipaksessa, joten kartalla näkyi esim. UKK:n kansallispuistossa vain 5 km reittejä. OSM:n reittirelaatiot (route=hiking/foot) olivat jo reititysverkossa, mutta eivät kartalla.
- Nyt tuonti tallentaa jokaisen OSM:n hiking/foot-reittirelaation tauluun `osm_routes` (nimi OSM:stä, pituus omasta viivasta), ja `routes_tile` piirtää ne Lipaksen reittien rinnalle samalla tyylillä koko Suomessa. Reititysverkko ei muuttunut.
- Lähderajaus: vain avoimet lähteet (OSM ODbL, Lipas CC BY 4.0). Luontoon.fi:stä tai muusta Metsähallituksen aineistosta ei kopioida, ladata eikä skrapata mitään. Pituudet, nousut ja vaikeus lasketaan itse viivasta ja MML:n korkeusmallista.
- Reitti- ja kohdesivuilla kansallispuistossa on linkki ”Lisätietoa luontoon.fi:ssä” puiston sivulle (`luontoonParkUrl`, `config/site.ts`; pelkkä linkki, osoitteet tarkistettu 42 puistolle, Puurijärvi–Isosuolle ei löytynyt sivua).
- Ei otettu reititysverkkoon: OSM-polut, joilla on `foot=designated` tai hyvä näkyvyys mutta ei reittirelaatiota (suojelualueilla 1 313 km, UKK:ssa 562 km). Ne sisältävät merkitsemättömiä erämaapolkuja, ja Finhike reitittää vain merkityille reiteille. Merkintätageja (`trailblazed`, `osmc:symbol`, `marked_trail`) relaatioiden ulkopuolella on koko Suomessa vain noin 90 km.

- **Otsikot ja kuvaukset**: jokaisella sivulla on oma suomenkielinen otsikko (muoto ”… | Finhike”) ja kuvaus. Kohde- ja reittisivuilla ne tulevat datasta, esim. ”Valkealan laavu, Kouvola – kartta ja reitit | Finhike” ja ”Keisarinkierros, Utajärvi – retkireitti 20,7 km | Finhike”. Pääsanat: retkireitit, vaellusreitit, laavut, kodat, autiotuvat, retkeily Suomessa, reittisuunnittelu, varustelista.
- **Osoitteet**: sivuston perusosoite tulee muuttujasta `NEXT_PUBLIC_SITE_URL` (`config/site.ts`), joten siirto finhike.fi-domainiin on yksi muutos. Ilman muuttujaa käytetään Vercelin tuotanto-osoitetta. Canonical-osoite on sivun polku ilman hakuparametreja.
- **Hakuosoitteet**: vanhat etusivun hakuosoitteet (`/?q=…`, `/?kesto=…` jne.) ohjataan pysyvästi (308) sivulle `/suunnittele` samoin parametrein (`proxy.ts`). Hakuparametrein avattu `/suunnittele` ja `/kartta?q=…` saavat `X-Robots-Tag: noindex`; JSON-LD:n SearchAction osoittaa sivulle `/suunnittele?q=`.
- **Indeksointi**: kootuilla reiteillä, ”Tulossa pian” -sivuilla ja jaetuilla varustelistoilla on noindex. `robots.txt` estää `/api/` ja `/varustelista/`. `sitemap.xml` sisältää etusivun, suunnittelusivun, kartan, oppaan, tietoa-sivun, kaikki viralliset reitit ja aktiiviset kohteet pysäköintipaikkoja lukuun ottamatta (`seo.sitemapExcludeCategories` = parking: nimettömät pysäköintipaikat olisivat ohuita sivuja). 8.12.2026: 16 850 osoitetta. Sitemap päivittyy vuorokauden välein.
- **Jakokortit**: Open Graph- ja Twitter-kortti (`app/opengraph-image.tsx`, `app/twitter-image.tsx`: tumma pohja, logo ja etusivun otsikko), favicon `app/icon.svg`.
- **Hakulause osoitteessa** (`/?q=…`, myös hakukoneiden hakutoiminto): selain tulkitsee pelkän hakulauseen kerran samalla rajapinnalla kuin muut tekoälyhaut (`/api/haku/tulkitse`). Sama lause tulee välimuistista (`ai_cache`, `aiCache.searchHours`) ilman tekoälykutsua, ja oikeat kutsut kuluttavat samaa IP-kohtaista päivärajaa (`rateLimits.aiSearchPerDayAnonymous`). Tunnetut botit, linkkien esikatselijat ja automaatiotyökalut (`lib/bots.ts`) eivät käynnistä tulkintaa: selain ohittaa sen, ja rajapinta palauttaa niille 403 ilman tekoälykutsua. Ne saavat tavallisen etusivun. `/?q=…`- ja `/kartta?q=…`-vastauksissa on `X-Robots-Tag: noindex, follow` (`proxy.ts`). Tarkistettu 8.12.2026: kaksi samaa lausetta = 1 tekoälykutsu, Googlebot-, facebookexternalhit-, bingbot- ja tyhjä user agent = 403 ja 0 kutsua.
- **Rakenteinen data**: etusivulla WebSite ja hakutoiminto (`/?q=…`), kohteilla Place, reiteillä TouristTrip ja yöpaikat reittisuunnitelmana (ItemList).
- **Yksi h1 jokaisella sivulla** ja `html lang="fi"`. Kuvilla on alt-tekstit: valokuvissa kuvaus suomeksi, kumppanituotteen kuvassa tuotteen nimi.
- **Suorituskyky**: MapLibre latautuu etusivulla ja reittisivulla vasta, kun kartta on lähellä näkyvää aluetta. Fonteista esiladataan vain latin-osajoukko (ä, ö, å kuuluvat siihen). Reitti- ja kohdesivun latausvaiheen paikkamerkki on näytön korkuinen, joten alatunniste ei hyppää.
- **Lighthouse** (tuotantokäännös paikallisesti, 8.12.2026; Performance / Accessibility / Best Practices / SEO):

  | Sivu | Ennen | Jälkeen |
  |---|---|---|
  | Etusivu, puhelin | 34 / 100 / 96 / 100 | 93 / 100 / 100 / 100 |
  | Etusivu, työpöytä | 99 / 100 / 96 / 100 | 100 / 100 / 100 / 100 |
  | Reittisivu, puhelin | 56 / 100 / 96 / 90 | 93 / 100 / 100 / 91 |
  | Reittisivu, työpöytä | 93 / 100 / 96 / 90 | 100 / 100 / 100 / 91 |

  Omien kuvien jälkeen (8.12.2026): etusivu puhelimella 92 / 100 / 100 / 100 (LCP on nyt hero-kuva, 3,3 s), työpöydällä 100 / 100 / 100 / 100.

  Reittisivun SEO 91: Next.js striimaa kohde- ja reittisivujen metatiedot `<body>`-osaan, koska ne riippuvat datasta. Lighthouse etsii kuvausta vain `<head>`-osasta. Googlebot lukee koko DOMin, ja somebottien (esim. facebookexternalhit) vastauksessa tiedot ovat `<head>`-osassa (tarkistettu).

## Ansainta, juridiikka ja analytiikka

Ansaintaa ei rakenneta näkyviin ennen vaihetta 3, mutta tietomalli varautuu siihen. Juridiikasta tehdään heti vain lähdemaininnat, ja muut pakolliset osat ennen julkista julkaisua.

**Ansaintamallit, joihin varaudutaan**:

- kumppanituotteet varustelistassa (`partner_products`, rakenne valmis 9.12.2026), merkitään aina ”Kaupallinen yhteistyö”
- premium-tilaus (`profiles.is_premium`): esim. offline-kartat, rajattomat varustelistat
- yhteistyökumppanit (`sponsored`-lippu): varaustuvat, opasyritykset, välinevuokraamot, aina merkintä ”Kaupallinen yhteistyö”

**Juridiikka**:

| Osa | Milloin | Toteutus |
|---|---|---|
| Lähdemaininnat | Vaihe 1 | Kartan kulmassa (MapLibre attribution): © Maanmittauslaitos, © OpenStreetMap-tekijät, Lipas / Jyväskylän yliopisto. Kohde- ja reittisivulla datan lähde. Kuvissa tekijä ja lisenssi. `/tietoa`-sivulla kaikki lisenssit |
| Evästesuostumus | Ennen julkaisua | GA4 ladataan vasta suostumuksen jälkeen (Google Consent Mode v2). Banneri: ”Hyväksy” ja ”Hylkää” yhtä näkyvinä |
| Tietosuojaseloste | Ennen julkaisua | GDPR: mitä kerätään (tilitiedot, arviot, kuvat, analytiikka), miksi, kauanko, oikeudet. Pohjan tekee Claude Code, sisältö tarkistetaan |
| Käyttöehdot ja vastuuvapaus | Ennen julkaisua | Reitit ja varustelistat ovat suosituksia, automaattiset reitit voivat sisältää virheitä, käyttäjä vastaa omasta turvallisuudestaan, käyttäjäsisällön säännöt |
| Tilin ja datan poisto | Vaihe 2 | Käyttäjä voi poistaa tilinsä ja sisältönsä itse `/omat`-sivulta |

Allergioita ja ruokavalioita ei kysytä, joten palvelu ei käsittele terveystietoja. IP-osoitteet tallennetaan käyttörajoja varten vain tiivisteenä (hash + suola), ja ne poistetaan 48 tunnin jälkeen.

**Analytiikka**: Google Analytics 4. Seurattavat tapahtumat: haku (tekoäly / suodatin), reittisivun avaus, varustelistan luonti, GPX-lataus, jakolinkin luonti.

## Vaiheistus ja hyväksymiskriteerit

Toteutus etenee neljässä vaiheessa. Seuraava vaihe alkaa vasta, kun edellisen hyväksymiskriteerit täyttyvät.

**Ydin ensin, yhteisö vasta kun ydin toimii**

<!-- PDF:n kaavio "vaiheistus · 4 vaihetta, 3 porttia" taulukkona. Vaihe 1 on kaaviossa korostettu. -->

| **Vaihe 1: Ydin** | Vaihe 2: Yhteisö | Ennen julkaisua | Vaihe 3: Kasvu |
|---|---|---|---|
| Reitityskoe ensin | Google- ja Apple-tili | Evästebanneri | Englanti |
| Datatuonti viikoittain | Suosikit ja arviot | Tietosuojaseloste | Kumppanilinkit |
| Kartta, haku, suodatus | Kuvat | Käyttöehdot | Premium ja yhteistyöt |
| Reitit ja pisteytys | Kuntoilmoitukset | Domain ja tuotanto | Oikea ajoaika |
| Varustelista | Moderointi ja admin | | |

Portit vaiheiden välissä: Vaihe 1 → **Kriteerit 1 täyttyvät** → Vaihe 2 → **Kriteerit 2 täyttyvät** → Ennen julkaisua → **Julkaistu** → Vaihe 3.

*vaiheistus · 4 vaihetta, 3 porttia*

Vaihe 1 on korostettu, koska siihen kuuluu kaikki, mitä käyttäjä tarvitsee retken löytämiseen ja suunnitteluun ilman tiliä.

### Vaihe 1: Ydin

Toteutusjärjestys:

1. Projektipohja: Next.js, Supabase, i18n, design-tokenit, `app_config`, CI.
2. **Reitityskoe**: merkittyjen reittien verkko pgRoutingiin, mittaa tietokannan koko ja yhden 2 yön haun kesto. Raportoi tulokset ennen jatkamista.
3. Tuontiputki (Lipas + OSM + SYKE + korkeus) ja GitHub Actions -ajastus.
4. Kartta ja kohdesivut.
5. Reittien kokoaminen, pisteytys ja vaikeus. Mukaan rengasreittien lisäksi edestakaiset ja päästä päähän -reitit. Rengasreitin toistoraja pysyy 20 %:ssa. Jos toistoa on enemmän, reittiä ei hylätä, vaan reittityypiksi tulee ”osittain edestakainen” (päätös 7.12.2026).
6. Haku ja suodattimet, tekoälyhaku.
7. Reittisivu, korkeusprofiili, GPX, tekoälykuvaukset.
8. Varustelista, testisarja, PDF ja jakolinkki.
9. Opas ja tietoa-sivu, lähdemaininnat.

Hyväksymiskriteerit:

- [x] Supabasen data reititysverkko mukaan lukien mahtuu alle 400 Mt:iin, ja 2 yön haku Tampereen ympäriltä valmistuu alle 8 s:ssa (8.12.2026: 103 Mt, haku 1,1–2,3 s).
- [x] Viikoittainen tuonti ajaa GitHub Actionsissa ilman virheitä ja kirjaa tulokset `import_runs`-tauluun.
- [x] Kartalla näkyvät kaikki kohdetyypit klustereina, kategoriat voi kytkeä, ja näkymä toimii puhelimella.
- [x] Haku ”helppo 2 yön retki järven rannalla lähellä Tamperetta” tuottaa oikeat suodatinchipit ja vähintään 3 reittiä (8.12.2026: chipit 2 yötä, Helppo, Tampere, Vesistön lähellä; 5 reittiä, joista 1 koottu ja 4 virallista).
- [x] Reittisivulla näkyvät etapit, korkeusprofiili, pisteet erittelyineen, luotettavuusmerkki ja merkitsemättömän polun kilometrit. GPX-lataus toimii (8.12.2026). Kuvagalleria, kuntoilmoitukset ja arviot tulevat vaiheessa 2.
- [x] Varustelistan testisarja menee läpi, ja PDF, jakolinkki ja käyttöraja toimivat (9.12.2026: 20/20 skenaariota kehotteen versiolla 2; ensimmäinen ajo 17/20 johti kehotteen tarkennuksiin: lasten omat tarpeet, vedenpuhdistus myös keitettäessä. Tiivistetty lista, kolme tärkeystasoa ja kumppanirakenne: 20/20 versiolla 7, 19–36 riviä (2 yötä 32–33) ja 21–47 s per lista; välivaiheen 13/20 johti kausikohtaiseen ”aina mukaan” -listaan: hyttyskarkote, punkkipihdit, aurinkosuoja, sukset tai lumikengät, varavirta).
- [x] Lähdemaininnat näkyvät kartassa, kohteissa ja kuvissa (8.12.2026: kartan kulmassa © Maanmittauslaitos, © OpenStreetMap-tekijät ja Lipas kaikilla kartoilla, kohde- ja reittisivulla datan lähde, alatunnisteessa ja `/tietoa`-sivulla kaikki lisenssit. Kuvia ei vielä ole: ne tulevat vaiheessa 2, ja kuvien tekijä ja lisenssi lisätään silloin).

#### Reitityskokeen tulokset (7.12.2026)

**Ensimmäinen koe (hylätty):** koko OSM-polkuverkko ei riitä yksinään (noin 30 000 irrallista palaa), ja teiden kanssa verkko vie koko Suomesta noin 450–570 Mt tiivistettynä. Se ei mahdu Supabase Freen 500 Mt:iin. Oman palvelimen vaihtoehto hylättiin.

**Päätös:** reititysverkkoon vain merkityt retkeily- ja ulkoilureitit sekä yhdyspolut yöpymispaikoille. Kaikki pysyy Supabasessa. Yhdyspolun enimmäispituus nostettiin 500 m:stä 1000 m:iin (`routing.connectorMaxM`). Silloin verkkoon liittyy 2 500 yöpymispaikkaa (+81), yhdyspolkuja on 164 km (+58 km) ja verkon koko kasvaa noin 1 Mt (19 → 20 Mt). Alla olevat luvut on mitattu 500 m:n rajalla.

Mitattu koko Suomesta:

- Lähteet: OSM:n route=hiking/foot-relaatioissa noin 27 000 wayta. Lipaksesta 4405 retkeilyreitti 9 900 km, 4404 luontopolku 3 000 km, 4406 monikäyttöreitti 700 km ja 4403 kävelyreitti 2 500 km. Lipaksen reiteistä noin 38 % on päällekkäisiä OSM:n tai toisen Lipas-tason kanssa ja poistetaan.
- Verkko: noin 19 700 km, 43 700 kaarta, 33 000 solmua ja 2 100 erillistä osaa. Suurimmat yhtenäiset osat ovat 1 240, 580 ja 550 km.
- Yöpymispaikat: 6 800 kohdetta (OSM + Lipas). Verkkoon liitettiin 2 400 (36 %), joista 580 polkua pitkin, 1 720 suoraan (alle 30 m) ja 110 suoralla varayhteydellä (alle 100 m). Yhdyspolkuja on yhteensä noin 106 km. 4 000 kohdetta on yli 500 m päässä merkitystä reitistä, ja niitä ei voi käyttää generoiduissa reiteissä.
- Koko Supabasessa: kaaret 15 Mt ja solmut 5 Mt, eli verkko noin 20 Mt. Koko tietokanta kokeen aikana oli 62 Mt, josta 23 Mt oli kokeen pistetaulu (kaikki 45 000 pysäköintipaikkaa).
- 2 yön haku (Supabase Free, toisen ajon aika): Tampere 0,2–0,3 s kaikilla vaikeustasoilla, Nuuksio 0,25 s, Koli 0,2 s, Saariselkä 0,2 s. Aikaraja 8 s ei ole ongelma.
- Tulokset: Tampereen ympäriltä löytyy 24–50 ehdokasta, mutta yksikään 2 yön rengasreitti ei täytä 20 %:n uudelleenkäyttörajaa (ehdokkaissa 41–48 % samoja kaaria, koska verkko on harva). Nuuksiosta löytyi 2 ja Kolilta 1 rengasreitti. Saariselän ympäristön verkko on lähteissä harva (noin 100 km 50 km säteellä).
- Avoimet kohdat: edestakaiset ja päästä päähän -reitit sekä uudelleenkäyttörajan arvo vaiheessa 5. Mahdollinen lisälähde Lapin reiteille selvitetään tuontiputken yhteydessä.
- Prototyyppi ja skriptit: `scripts/experiments/routing/`.

**Ensimmäinen tuonti (7.12.2026):** 30 600 kohdetta (laavut 4 300, kodat 900, autiotuvat 690, varaustuvat 140, leiripaikat 750, tulipaikat 3 200, näköalapaikat 2 200, pysäköinnit 15 300, WC:t 2 800, vesipisteet 310), 2 370 Lipaksen reittiä, 18 200 suojelualuetta (kansallispuistoja 42). Reititysverkossa on 19 800 km ja 43 700 kaarta. Verkkoon liittyy 2 620 yöpymispaikkaa 6 810:stä (1000 m:n yhdyspolut). Tietokanta on noin 90 Mt. Ajo kestää noin 5 min, ja toistoajo ilman muutoksia noin 3,5 min.

#### Reittien kokoamisen testi (8.12.2026)

`scripts/routes/test-search.ts`: säde 50 km, kaikki yöpymistavat (myös vapaa telttailu), reittityyppi mikä tahansa. Luku on tallennettujen reittien määrä samankaltaisten karsinnan jälkeen (enintään 20). Suluissa haun kesto.

| Alue | Yöt | Helppo | Keskivaativa | Vaativa |
|---|---|---|---|---|
| Tampere | 0 | 8 (2,2 s) | 8 (1,9 s) | 5 (2,4 s) |
| Tampere | 1 | 8 (2,7 s) | 3 (3,0 s) | 2 (3,3 s) |
| Tampere | 2 | 3 (1,1 s) | 1 (2,3 s) | 1 (1,6 s) |
| Nuuksio | 0 | 20 (3,6 s) | 20 (4,1 s) | 17 (5,3 s) |
| Nuuksio | 1 | 20 (4,6 s) | 16 (5,6 s) | 14 (6,1 s) |
| Nuuksio | 2 | 12 (2,4 s) | 5 (2,5 s) | 3 (3,3 s) |
| Koli | 0 | 17 (1,1 s) | 20 (1,3 s) | 19 (1,6 s) |
| Koli | 1 | 20 (1,8 s) | 20 (3,1 s) | 20 (3,7 s) |
| Koli | 2 | 7 (0,7 s) | 6 (1,0 s) | 5 (1,3 s) |

- Suurin osa on edestakaisia tai osittain edestakaisia. Aitoja rengasreittejä (toisto ≤ 20 %) löytyi vain muutama: Nuuksiosta 6 ja Kolilta 4 eri hauista, Tampereelta ei yhtään. Verkko on harva, kuten reitityskokeessa.
- Tampereen 2 yön reitit ovat kaikki osittain edestakaisia. Helppo 2 yön haku antaa 3 reittiä, eli vaiheen 1 hakukriteerin vähimmäismäärän.
- Vapaan telttailun yöpymisiä on mukana etenkin Kolilla ja Nuuksiossa.
- Tuonti kestää nyt noin 8 min: rauhallisuusluvut ja telttapaikat lisäävät noin 1 min ja pisteytyksen viitejakauma noin 3,5 min.

### Vaihe 2: Yhteisö

- [ ] Google-kirjautuminen toimii (Apple, kun kehittäjätili on hankittu).
- [ ] Arvio muuttaa reitin pisteitä kaavan mukaan, ja 3 ”Kuljin tämän” -merkintää (ka ≥ 3,5) nostaa reitin käyttäjien vahvistamaksi.
- [ ] Kuvat pakataan selaimessa ja menevät moderointiin. Epäselvät päätyvät admin-jonoon.
- [ ] Kuntoilmoitus näkyy kartalla ja vanhenee 60 päivässä.
- [ ] Käyttäjä voi poistaa tilinsä ja sisältönsä.

### Ennen julkaisua

- [ ] GA4 ei lataudu ennen suostumusta (tarkistettu selaimen verkkoliikenteestä).
- [ ] Tietosuojaseloste ja käyttöehdot julkaistu ja linkitetty alatunnisteeseen.
- [ ] Domain finhike.fi osoittaa tuotantoon.

### Vaihe 3: Kasvu

Englanninkieliset käännökset, kumppanilinkit varustelistaan, premium-ominaisuudet, yhteistyökumppanien näkyvyys ja oikea ajoaikalaskenta. Kaupallinen käyttö vaatii siirron Vercel Prolle tai muualle.

## Riskit ja avoimet kysymykset

Suurin tekninen riski on lennossa laskettava reititys ilmaisella tietokantatasolla ja merkittyjen reittien verkon harvuus. Se kannattaa testata vaiheen 1 alussa ennen käyttöliittymätyötä.

| Riski | Vaikutus | Varasuunnitelma |
|---|---|---|
| Reititysverkko + kohteet ylittävät Supabasen 500 Mt | Tuonti epäonnistuu | Koko polku- ja tieverkko ei mahtunut (noin 450 Mt). Päätös: vain merkityt reitit + yhdyspolut, noin 20 Mt |
| Merkittyjen reittien verkko on harva | Monilta alueilta ei löydy monipäiväisiä rengasreittejä | Edestakaiset ja päästä päähän -reitit, rengasreitin uudelleenkäyttörajan tarkistus (koe: Tampereen ehdokkaissa 41–48 % samoja kaaria), puuttuvien reittien lisäys `curated`-reitteinä |
| Reittihaku ylittää 8 s aikarajan | Huono käyttökokemus | Pienempi hakusäde, kevyempi graafi (vain risteyssolmut), välimuisti, tai esilaskenta suosituimmille alueille myöhemmin |
| Yhdyspolku tai OSM-reittirelaatio on huonokuntoinen tai vanhentunut | Väärää tietoa, turvallisuus | Yhdyspolkujen km aina näkyviin, korkeampi kaaripaino, luotettavuusmerkki, käyttäjien vahvistus |
| Vapaan telttailun paikka on yksityispihalla tai kielletyllä alueella | Juridinen ja maine | Etäisyysrajat, suojelualueiden poissulku, näkyvä huomautus. Avoin kysymys: käytetäänkö myös MML:n rakennusdataa OSM:n lisäksi |
| Tekoälyn varustelistasta puuttuu tärkeä varuste | Turvallisuus | Pakolliset kategoriat kehotteessa, testisarja, vastuuvapausteksti |
| Tekoälykulut karkaavat | Budjetti | Käyttörajat, välimuisti, kova kuukausiraja konsolissa, kulujen seuranta adminissa |
| Lipaksen rajapinta tai tyyppiluokitus muuttuu | Tuonti rikkoutuu | Tyyppikoodit konfiguraatiossa, tuonti kirjaa virheet eikä poista dataa |

**Avoimet kysymykset**:

- [ ] Onko Finhike.fi-domain vapaa? Varaa se.
- [ ] Talvireitit: käytetäänkö Lipaksen latu- ja lumikenkäreittejä talvisesongissa omana reittiverkkonaan?
- [ ] Mistä omat kuvat kuratoiduille reiteille?
- [ ] Kuka moderoi admin-jonoa vaiheessa 2?
- [ ] Päästä päähän -reittien päätepisteiksi julkisen liikenteen pysäkit: tarvitaan lähde (esim. Digitransit tai GTFS-aineistot). Nyt vain pysäköinti. Hakusuodatin ”Julkinen liikenne” on piilotettu, kunnes aineisto on tuotu.
- [ ] Vaikeuden maastokriteeri: tunturi- ja suomaasto puuttuvat datasta (esim. MML:n maastotietokannan suot ja korkeusraja).
- [ ] Karttahaku: valitun reitin korostus kartalla oranssiksi (ember) nykyisen valkoisen sijaan sekä lähtö- ja päätepisteen merkit kartalle. Myöhemmin, ei nyt (kirjattu 8.12.2026).
- [ ] Olemattomat reitti-, kohde- ja varustelistasivut (`/reitit/[slug]`, `/kohteet/[id]`, `/varustelista/[token]`) palauttavat tilakoodin 200 eikä 404, vaikka sivulla näkyy ”ei löytynyt” -sisältö. Myöhemmin (kirjattu 8.12.2026).
- [ ] Ruokasuunnitelma varustelistaan (ateriat päivittäin, määrät, vedentarve) ja ruokavalio/allergiat-kenttä lisätään myöhemmin. Poistettiin 9.12.2026, jotta lista pysyy tiiviinä ja valmistuu alle minuutissa. Ruokavaliota ei saa tallentaa eikä sisällyttää välimuistin tiivisteeseen (kirjattu 9.12.2026).
- [ ] Tyyppikartoitus: osa kodista näkyy autiotupina (esim. Pohjankota, Karhukota, Haavepalo kota). Syy: OSM:n `shelter_type=basic_hut` (ja osin `tourism=wilderness_hut`) kartoitetaan autiotuvaksi, vaikka nimi tai muut tagit kertovat kodasta. Korjataan tuonnin tyyppikartoituksessa myöhemmin, ei vaiheessa 1 (kirjattu 8.12.2026). Reitityksessä molemmat ovat yöpymispaikkoja, joten reittien kokoamiseen tällä ei ole vaikutusta, vain yöpymistavan nimeen.
