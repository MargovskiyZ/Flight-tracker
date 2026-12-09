import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeTfs, encodeTfsForTest, parseGoogleFlightsUrl } from "../lib/gflights-url.ts";
import { pickOption, normFlightNo } from "../lib/serpapi.ts";

test("decodes a round trip with selected flights", () => {
  const tfs = encodeTfsForTest({
    trip: 1, cabin: 1, adults: 2,
    legs: [
      { date: "2027-03-03", from: "SFO", to: "EWR", flights: [["UA", "1234"]] },
      { date: "2027-03-10", from: "EWR", to: "SFO", flights: [["UA", "567"], ["UA", "89"]] },
    ],
  });
  const url = `https://www.google.com/travel/flights/booking?tfs=${tfs}&curr=USD&hl=en`;
  const t = parseGoogleFlightsUrl(url)!;
  assert.equal(t.trip_type, "round_trip");
  assert.equal(t.origin, "SFO");
  assert.equal(t.destination, "EWR");
  assert.equal(t.depart_date, "2027-03-03");
  assert.equal(t.return_date, "2027-03-10");
  assert.deepEqual(t.outbound_flights, ["UA1234"]);
  assert.deepEqual(t.return_flights, ["UA567", "UA89"]);
  assert.equal(t.adults, 2);
  assert.equal(t.currency, "USD");
});

test("decodes a one-way search with no flight picked", () => {
  const tfs = encodeTfsForTest({ trip: 2, cabin: 3, legs: [{ date: "2027-01-15", from: "JFK", to: "LHR" }] });
  const t = decodeTfs(tfs)!;
  assert.equal(t.trip_type, "one_way");
  assert.equal(t.origin, "JFK");
  assert.equal(t.destination, "LHR");
  assert.deepEqual(t.outbound_flights, []);
  assert.equal(t.cabin, 3);
});

test("text-style q= links", () => {
  const t = parseGoogleFlightsUrl("https://www.google.com/travel/flights?q=Flights%20to%20JFK%20from%20SFO%20on%202027-02-01%20through%202027-02-08")!;
  assert.equal(t.origin, "SFO");
  assert.equal(t.destination, "JFK");
  assert.equal(t.trip_type, "round_trip");
  assert.equal(t.return_date, "2027-02-08");
});

test("garbage tfs returns null", () => {
  assert.equal(decodeTfs("not-a-real-thing"), null);
});

test("flight number normalising", () => {
  assert.equal(normFlightNo("UA 1234"), "UA1234");
  assert.equal(normFlightNo("b6 0123"), "B6123");
  assert.equal(normFlightNo("AA100"), "AA100");
});

test("matching SerpApi options", () => {
  const opts = [
    { price: 300, flights: [{ flight_number: "UA 1" }, { flight_number: "UA 2" }] },
    { price: 250, flights: [{ flight_number: "DL 9" }] },
    { price: 280, flights: [{ flight_number: "UA 1234" }] },
    { flights: [{ flight_number: "AS 5" }] },
  ];
  assert.equal(pickOption(opts, [])!.price, 250);
  assert.equal(pickOption(opts, ["UA1234"])!.price, 280);
  assert.equal(pickOption(opts, ["UA1", "UA2"])!.price, 300);
  assert.equal(pickOption(opts, ["UA1"])!.price, 300); // partial (only first leg known)
  assert.equal(pickOption(opts, ["AS5"]), null); // no price
  assert.equal(pickOption(opts, ["WN1"]), null);
});
