const EXCHANGES_URL = new URL("../data/exchanges.json", import.meta.url);

function isValidExchange(entry) {
  return (
    entry &&
    Number.isInteger(entry.cardId) &&
    Number.isFinite(entry.price) &&
    entry.price > 0
  );
}

export async function loadExchanges() {
  let response;

  try {
    response = await fetch(EXCHANGES_URL);
  } catch (error) {
    throw new Error(
      "The exchanges file could not be loaded. Serve the project from a local web server.",
      { cause: error }
    );
  }

  if (!response.ok) {
    throw new Error(`The exchanges file returned ${response.status}.`);
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error("The exchanges file is not a list.");
  }

  const exchanges = data.filter(isValidExchange);
  if (exchanges.length === 0) {
    throw new Error("There are no valid players in the exchanges file.");
  }

  return exchanges;
}
