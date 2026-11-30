# Versionsanteckning – 0.6.074

Admin och superadmin kan radera inställda pass från schemat, även passerade tillfällen. Radera från schemat kräver att passet redan är inställt och en bekräftelse i gränssnittet. Tillfället försvinner ur schema, bokningslistor och visningsskärm; bokningar och historik sparas internt. Automatiska ursprungsmarkörer bevaras så att tillfället inte återskapas. Ingen återställningsknapp finns på sidan.

Inställda gemensamma event kan också tas bort från alla deltagande hems scheman. SA eller admin i samtliga berörda hem krävs, och revisionen kontrolleras. Eventansvar ensam räcker inte. Åtgärder loggas utan privata fält. Manual och README är uppdaterade.

Verifiering: fullständig körning omfattade 166 tester, varav 165 passerade direkt. Arkiveringstestet hittade en saknad spärr mot vanlig redigering av ett borttaget pass. Spärren rättades och det berörda integrationstestet passerade vid omkörning. Testerna kontrollerar lokal rollbehörighet, separata katthem, aktiva pass, historiska tillfällen, bevarade bokningar, gömda listor, automatiska tillfällen och gemensamma events revisionsskydd.

## Utkast till uppdateringsnyhet

Rubrik: Uppdatering 0.6.074 – radera inställda pass från schemat

Admin och superadmin kan nu ta bort inställda pass från schemat med Radera från schemat i passets hantering. Även gamla inställda tillfällen kan tas bort. Bokningar och historik sparas, och automatiska tillfällen dyker inte upp igen. Gemensamma event tas bort i samtliga berörda hem och kräver rätt behörighet. Manualen är uppdaterad.

Publiceras en gång för samtliga katthem med autentiserad driftåtkomst efter lyckad push. Sluttid är verklig pushtid plus exakt 72 timmar. Ingen pushtid har fastställts.
