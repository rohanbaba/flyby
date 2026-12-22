# Flyby CSV format

Flyby reads Flighty's CSV export directly. Any other flight log works too if
it is saved as a CSV with these columns (the header names are matched
loosely, so `Origin` works as well as `from`):

| Column    | Required | Example     | Notes                                   |
|-----------|----------|-------------|-----------------------------------------|
| `date`    | no       | 2026-03-30  | YYYY-MM-DD is safest                    |
| `from`    | yes      | BOM         | 3-letter IATA airport code              |
| `to`      | yes      | SFO         | 3-letter IATA airport code              |
| `airline` | no       | Air India   | shown on screen                         |
| `flight`  | no       | AI179       | shown on screen                         |
| `trip`    | no       | Japan 2026  | lets you render one trip with `--trip`  |

Flights are shown by date. Without dates they are shown in the order of the
file, so put them in the order you flew.

You can build this in Excel or Google Sheets and export it as CSV.
See `data/sample/sample-flights.csv` for a full example.
