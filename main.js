const fs = require("node:fs/promises");
const http = require("node:http");
const { Command } = require("commander");
const { XMLBuilder } = require("fast-xml-parser");

function toBoolean(value) {
  return String(value).toLowerCase() === "true";
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function extractRecords(parsedJson) {
  if (Array.isArray(parsedJson)) {
    return parsedJson;
  }
  if (parsedJson && typeof parsedJson === "object") {
    const firstArray = Object.values(parsedJson).find((value) =>
      Array.isArray(value),
    );
    if (firstArray) {
      return firstArray;
    }
    return [parsedJson];
  }
  return [];
}

function filterHousePriceData(records, query) {
  const onlyFurnished = toBoolean(query.get("furnished"));
  const maxPrice = toNumber(query.get("max_price"));

  return records
    .filter((record) => {
      const furnishingstatus = String(record.furnishingstatus ?? "").toLowerCase();
      const price = Number(record.price);

      if (onlyFurnished && furnishingstatus !== "furnished") {
        return false;
      }
      if (maxPrice !== null && !(price < maxPrice)) {
        return false;
      }
      return true;
    })
    .map((record) => ({
      price: String(record.price ?? ""),
      area: String(record.area ?? ""),
      furnishingstatus: String(record.furnishingstatus ?? ""),
    }));
}

function convertToXml(houses) {
  const builder = new XMLBuilder({
    format: true,
    suppressEmptyNode: true,
  });

  return builder.build({
    houses: {
      house: houses,
    },
  });
}

async function readAndBuildXml(inputFilePath, query) {
  const content = await fs.readFile(inputFilePath, "utf8");
  const parsedJson = JSON.parse(content);
  const records = extractRecords(parsedJson);
  const filtered = filterHousePriceData(records, query);
  return convertToXml(filtered);
}

async function run() {
  const program = new Command();
  program.helpOption(false);
  program
    .requiredOption("-i, --input <path>", "path to JSON input file")
    .requiredOption("-h, --host <host>", "host for HTTP server")
    .requiredOption("-p, --port <port>", "port for HTTP server");

  program.parse(process.argv);
  const options = program.opts();

  try {
    await fs.access(options.input);
  } catch {
    console.error("Cannot find input file");
    process.exit(1);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${options.host}:${options.port}`);
      const xml = await readAndBuildXml(options.input, url.searchParams);

      await fs.writeFile("last-response.xml", xml, "utf8");

      res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8" });
      res.end(xml);
    } catch (error) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Server error: ${error.message}`);
    }
  });

  server.listen(Number(options.port), options.host, () => {
    console.log(`Server started at http://${options.host}:${options.port}`);
  });
}

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
