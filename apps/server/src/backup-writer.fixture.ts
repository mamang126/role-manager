// Child process for backup.test.ts: keeps creating rooms in the database until it is killed.
// It prints the number of rooms it has committed after each one.
import { openDatabaseHandle } from "@role-manager/db";

const [databasePath, userId] = process.argv.slice(2);
const handle = openDatabaseHandle(databasePath!);
for (let n = 1; ; n++) {
  await handle.rooms.create({
    name: `Writer ${n}`,
    systemId: "dnd5e",
    systemVersion: "5.2.1",
    createdBy: userId!,
  });
  console.log(n);
  await Bun.sleep(3);
}
