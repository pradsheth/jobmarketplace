# Nearby restaurants MCP server

An [MCP](https://modelcontextprotocol.io) server that lets Claude look up restaurants, fast food places, and franchise/chain locations near an address, city, or ZIP code. It's meant to help Shiftly users find hourly employers near them.

It uses free [OpenStreetMap](https://www.openstreetmap.org) data (Nominatim for turning a place name into coordinates and Overpass for finding restaurants), so **no API key or account is needed**.

## Tools

| Tool | What it does |
| --- | --- |
| `search_nearby_restaurants` | Restaurants near a `location` (or `latitude` + `longitude`), nearest first. Optional filters: `radius_miles` (default 1, max about 6), `brand` (e.g. "Chipotle"), `cuisine` (e.g. "pizza"), `include_fast_food`, `include_cafes`, `limit`. Each result has name, brand, type, cuisine, address, distance, coordinates, website, phone, hours, and an OpenStreetMap link. |
| `list_restaurant_brands_nearby` | The franchises and chains in an area (default 3 miles), with the number of locations and the nearest one. Handy for building a franchise list for the job board. |

Example prompts once it's connected:

- "Which restaurant franchises are within 3 miles of 78701?"
- "Find Starbucks and Chick-fil-A locations near Downtown Austin."
- "List pizza places within 2 miles of 1600 Pennsylvania Ave, Washington DC."

## Setup on a Mac

You need Python 3.10+ and the `mcp` package. The simplest way is [uv](https://docs.astral.sh/uv/), which installs Python and the package for you (no Node.js required):

```sh
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Then find the full path to `uv` (you'll need it below):

```sh
which uv     # e.g. /Users/you/.local/bin/uv
```

### Claude Desktop

Open **Claude > Settings > Developer > Edit Config** and add this to `claude_desktop_config.json` (use your own paths):

```json
{
  "mcpServers": {
    "nearby-restaurants": {
      "command": "/Users/you/.local/bin/uv",
      "args": ["run", "/Users/you/JobMarketplace/mcp-server/server.py"]
    }
  }
}
```

Restart Claude Desktop. The tools appear under the tools (slider) icon in the chat box.

### Claude Code

```sh
claude mcp add nearby-restaurants -- uv run /Users/you/JobMarketplace/mcp-server/server.py
```

### Without uv

```sh
cd mcp-server
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

Then use `/Users/you/JobMarketplace/mcp-server/.venv/bin/python` as the `command` and `["/Users/you/JobMarketplace/mcp-server/server.py"]` as the `args`.

## Tests

```sh
cd mcp-server
python3 -m unittest -v test_restaurants
```

The tests use canned responses, so they don't hit the network.

## Usage limits and data quality

- The public OpenStreetMap services are shared and free. This server follows their policies: at most one geocoding request per second, cached repeat lookups, a radius capped at 10 km, and an app-only User-Agent (`nearby-restaurants-mcp/0.1`) that carries no personal details. Don't use it for bulk scraping. For heavy use, point `NOMINATIM_URL` and `OVERPASS_URL` at your own instances or a paid provider. `NEARBY_RESTAURANTS_USER_AGENT` overrides the User-Agent.
- OpenStreetMap is community-mapped. Coverage is good in most US cities but can miss new or small places, and some chain locations lack a `brand` tag (they're counted as independent).
- Results include the required attribution: Data (c) OpenStreetMap contributors, ODbL.

## Optional upgrade: Google Places

If you need more complete or fresher data (ratings, current hours), you could swap the Overpass call in `restaurants.py` for the Google Places API "Nearby Search". That needs a Google Cloud account, an API key, and billing, and its terms limit how long results can be stored, so it isn't the default.
