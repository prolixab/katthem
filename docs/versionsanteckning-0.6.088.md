# Version 0.6.088

Passhistorik anonymiseras automatiskt efter tolv kalendermånader från varje pass sluttid. Rensningen körs en gång per dygn och omfattar även inställda pass och gemensamma event.

Gamla pass, bokningsrader, namn och fritexter tas bort. Anonym månadsstatistik bevaras. Intjänade passantal, grönmeriter och nödvändiga introduktionsantal bevaras som summeringar under engagemanget, även vid flytt mellan katthem. Kommande och ännu inte utgångna pass påverkas inte.

Under Administration → Passhistorik och anonym statistik visas senaste körningen och statistiken. Manualerna är uppdaterade. Alla 200 tester passerar, inklusive datumgränser, skottdag, återförsök, behörigheter, flytt och Dockerpaketering.
