import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { migrateSQLiteConfig } from '../utils'
import { switchFromFileBrowser } from './v1.5.8-stable_1-quantum'

export const current = VersionInfo.of({
  version: '#quantum:2.1.1-stable:0',
  releaseNotes: {
    en_US: `Updated FileBrowser Quantum to 2.1.1.

- Security: share links follow the owner's current permissions and scope, and expired shares or shares whose owner lost access stop working
- Security: upload-only shares no longer list their contents
- Security: search, the size viewer and the duplicate finder respect access rules and view permission
- Fix: folder sizes update correctly after new folders are added
- Fix: saving default sidebar links no longer creates a share
- Fix: overwrite, rename or skip prompts no longer repeat for the same operation

[Full release notes](https://github.com/gtsteffaniak/filebrowser/releases/tag/v2.1.1-stable)`,
    es_ES: `FileBrowser Quantum actualizado a 2.1.1.

- Seguridad: los enlaces compartidos siguen los permisos y el alcance actuales del propietario, y los compartidos caducados o cuyo propietario perdió el acceso dejan de funcionar
- Seguridad: los compartidos de solo subida ya no muestran su contenido
- Seguridad: la búsqueda, el visor de tamaños y el buscador de duplicados respetan las reglas de acceso y el permiso de visualización
- Corrección: el tamaño de las carpetas se actualiza correctamente al añadir carpetas nuevas
- Corrección: guardar los enlaces predeterminados de la barra lateral ya no crea un compartido
- Corrección: las preguntas de sobrescribir, renombrar u omitir ya no se repiten para la misma operación

[Notas completas](https://github.com/gtsteffaniak/filebrowser/releases/tag/v2.1.1-stable)`,
    de_DE: `FileBrowser Quantum auf 2.1.1 aktualisiert.

- Sicherheit: Freigabelinks folgen den aktuellen Berechtigungen und dem Bereich des Eigentümers; abgelaufene Freigaben oder solche, deren Eigentümer den Zugriff verloren hat, funktionieren nicht mehr
- Sicherheit: Nur-Upload-Freigaben listen ihren Inhalt nicht mehr auf
- Sicherheit: Suche, Größenanzeige und Duplikatsuche beachten Zugriffsregeln und Leseberechtigung
- Fehlerbehebung: Ordnergrößen werden nach dem Anlegen neuer Ordner korrekt aktualisiert
- Fehlerbehebung: Das Speichern der Standard-Seitenleistenlinks erstellt keine Freigabe mehr
- Fehlerbehebung: Abfragen zum Überschreiben, Umbenennen oder Überspringen wiederholen sich für denselben Vorgang nicht mehr

[Vollständige Versionshinweise](https://github.com/gtsteffaniak/filebrowser/releases/tag/v2.1.1-stable)`,
    pl_PL: `Zaktualizowano FileBrowser Quantum do 2.1.1.

- Bezpieczeństwo: linki udostępniania podlegają bieżącym uprawnieniom i zakresowi właściciela, a wygasłe udostępnienia lub te, których właściciel utracił dostęp, przestają działać
- Bezpieczeństwo: udostępnienia tylko do przesyłania nie wyświetlają już swojej zawartości
- Bezpieczeństwo: wyszukiwanie, przeglądarka rozmiarów i wyszukiwarka duplikatów przestrzegają reguł dostępu i uprawnienia do przeglądania
- Poprawka: rozmiary folderów aktualizują się poprawnie po dodaniu nowych folderów
- Poprawka: zapisanie domyślnych linków paska bocznego nie tworzy już udostępnienia
- Poprawka: pytania o nadpisanie, zmianę nazwy lub pominięcie nie powtarzają się dla tej samej operacji

[Pełne informacje o wydaniu](https://github.com/gtsteffaniak/filebrowser/releases/tag/v2.1.1-stable)`,
    fr_FR: `FileBrowser Quantum mis à jour vers 2.1.1.

- Sécurité : les liens de partage suivent les permissions et la portée actuelles du propriétaire, et les partages expirés ou dont le propriétaire a perdu l’accès cessent de fonctionner
- Sécurité : les partages en dépôt seul n’affichent plus leur contenu
- Sécurité : la recherche, l’analyseur de taille et le détecteur de doublons respectent les règles d’accès et la permission de lecture
- Correction : la taille des dossiers se met à jour correctement après l’ajout de nouveaux dossiers
- Correction : enregistrer les liens par défaut de la barre latérale ne crée plus de partage
- Correction : les demandes d’écraser, renommer ou ignorer ne se répètent plus pour la même opération

[Notes de version complètes](https://github.com/gtsteffaniak/filebrowser/releases/tag/v2.1.1-stable)`,
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
    // The only way in from File Browser; keep it on whichever version is current.
    other: {
      ['^2']: {
        up: async ({ effects }) => {
          await switchFromFileBrowser(effects)
          await migrateSQLiteConfig(effects)
        },
      },
    },
  },
  // The latest published unflavored File Browser version, which dependents' unflavored ranges accept.
}).satisfies('2.63.23:4')
