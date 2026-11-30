# Versionsanteckning – 0.6.075

Startsidan visar Nya volontäranmälningar (antal) för admin och superadmin när valt katthem har väntande självregistreringar. Knappen öppnar samma granskning som under Volontärer. Notisen är separat från godkännande av introduktion, uppdateras med bakgrundsuppdateringen och försvinner när inga anmälningar återstår. Godkännande och borttagning uppdaterar översikten direkt.

Endast antal ingår i administrativa tillstånds- och schemasvar. Väntande personuppgifter skickas inte till vanliga volontärer eller samordnare. Manual och README är uppdaterade.

Verifiering: 17 berörda tester passerar. Kontroller omfattar roller, nolläge, antal efter godkännande/borttagning, separata katthem, schemauppdatering och att privata registreringsuppgifter inte läcker i startsidesdata.

## Utkast till uppdateringsnyhet

Rubrik: Uppdatering 0.6.075 – nya volontäranmälningar på startsidan

Admin och superadmin ser nu väntande volontäranmälningar direkt på startsidan för valt katthem. Knappen Granska volontäranmälningar öppnar listan för godkännande. Notisen försvinner när alla anmälningar är hanterade. Manualen är uppdaterad.

Publicera en gång för alla katthem efter lyckad push med autentiserad driftåtkomst. Sluttid är verklig pushtid plus exakt 72 timmar. Ingen pushtid har fastställts.
