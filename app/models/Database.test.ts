/* oxlint-disable */
import { isObservableProp } from "mobx";
import stores from "~/stores";

describe("Database model", () => {
  test("applies the payload and is retrievable by id", () => {
    // Regression: the model had no constructor, so it never called
    // initialize() and was created with every field — including id —
    // undefined. The store then keyed every database under `undefined`,
    // and a document could never find the database anchored to it.
    const id = "bbbbbbbb-1111-1111-1111-111111111111";
    const database = stores.databases.add({
      id,
      name: "Feature tour",
      dataSchema: [],
      views: [],
    });

    expect(database.id).toBe(id);
    expect(database.name).toBe("Feature tour");
    expect(stores.databases.get(id)).toBe(database);
  });

  test("makes its fields observable", () => {
    const database = stores.databases.add({
      id: "bbbbbbbb-2222-2222-2222-222222222222",
      name: "Tracker",
    });

    expect(isObservableProp(database, "id")).toBe(true);
    expect(isObservableProp(database, "name")).toBe(true);
    // Declared on the model but absent from this payload.
    expect(isObservableProp(database, "dataSchema")).toBe(true);
  });
});
