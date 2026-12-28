# Stegvis översyn efter 1.0.006

Arbetslogg för den stegvisa lokala verifieringen inför version 1.0.007.

## Steg 1 – Deltagarantal
Regressionstest reproducerade felet: ett konto + ett manuellt namn + en aktivitetsperson gav 4 i stället för 3. Bemanningsvyn använder nu det redan färdigberäknade antalet från scheduleData utan att lägga till aktivitetspersoner en andra gång.

Verifiering steg 1: 62 tester passerade (portal, aktiviteter och schema).

## Steg 2 – Gemensamma schemakomponenter
Gemensam stilmall för passkort och valda knappar, samma mobilgräns 850 px och samma kontrastanpassade färgtema. Fullbemannade publika pass har neutral bakgrund för att inte förväxlas med egna bokningar.

Verifiering steg 2: 40 tester passerade.

## Steg 3 – Skonsam automatisk uppdatering
Bemanningsvyn behåller oförändrad DOM, återställer dagväljarfokus och gör inga periodiska anrop i dold flik. Fel tömmer fortfarande schemat.

Verifiering steg 3: 31 tester passerade, inklusive oförändrad DOM, dold flik och återgång med Idag.

## Steg 4 – Samlad namnhämtning
En databasfråga för alla synliga pass; tom vecka gör ingen namnfråga. Testet kontrollerar både resultat och antal frågor.

Verifiering steg 4: 21 tester passerade (visning och portal).

## Steg 5 – Konsekvent statisk cache
Gemensam innehållsbaserad ETag för publika skript och stilmallar. HTML och API-data behåller no-store. Docker-underlaget innehåller hjälpfunktionen.

## Steg 6 – Mindre första laddning
Manualens cirka 151 kB flyttas till en separat fil som laddas när avsnittet öppnas. Aktivitets- och statistikmodulens cirka 60 kB laddas när dess vy öppnas. Övrig administrationskod behålls i huvudskriptet för att undvika en större beroendeombyggnad.

Verifiering steg 5: 5 tester passerade (statisk cache, portal och samordnarbehörighet).

Verifiering steg 6: modulladdning och återförsök testade separat. Befintliga manualtester laddar nu den valfria manualfilen innan rollspecifika instruktioner kontrolleras.

## Samlad slutkontroll
- Hela testsviten: 322 passerade, 0 fel.
- JavaScript som index.html laddar direkt: 589 624 → 381 666 byte före komprimering (−35,3 %). Manual och aktivitetsadministration hämtas senare vid behov.
- Webbläsarkontroll i en separat lokal miljö med syntetiska konton och bokningar.
- Inloggat veckoschema och delad bemanningsvy granskade på dator (1280 px), mobil (390 px) och mindre surfplatta (800 px). Ingen horisontell överströmning i de granskade vyerna.
- Publik dagväljare ändrade visad dag. Båda schemana visade en dag på 390/800 px och sju kolumner på dator.
- Manualen laddade när avsnittet öppnades, sökning gav rätt kapitel, aktivitetsadministration öppnades via behovsladdad modul.
- Inga skriptfel registrerades i de granskade webbläsarflikarna.
- Verifieringen gjordes före commit och push. Inga produktionsdata ändrades under granskningen.
