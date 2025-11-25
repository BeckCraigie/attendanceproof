import * as fs from "fs";
import * as path from "path";

const CONTRACT_NAME = "AttendanceProof";
const contractsRoot = path.resolve("../contracts");
const deploymentsDir = path.join(contractsRoot, "deployments");
const outdir = path.resolve("./abi");

function line() {
  return "\n============================================================\n";
}

function ensureOutdir() {
  if (!fs.existsSync(outdir)) {
    fs.mkdirSync(outdir, { recursive: true });
  }
}

function readDeployment(chainName, chainId, optional) {
  const chainDir = path.join(deploymentsDir, chainName);
  if (!fs.existsSync(chainDir)) {
    if (!optional) {
      console.error(`${line()}Missing deployments for ${chainName}. Run 'pnpm --filter attendance-proof-contracts deploy:${chainName === "localhost" ? "localhost" : "sepolia"}'${line()}`);
      process.exit(1);
    }
    return undefined;
  }
  const json = JSON.parse(fs.readFileSync(path.join(chainDir, `${CONTRACT_NAME}.json`), "utf-8"));
  json.chainId = chainId;
  return json;
}

function writeFiles(abiObj, localhost, sepolia) {
  const abiTs = `/*
  Auto-generated.
  Command: 'npm run genabi'
*/
export const ${CONTRACT_NAME}ABI = ${JSON.stringify({ abi: abiObj.abi }, null, 2)} as const;
`;

  const sepoliaAddress = sepolia?.address ?? "0x0000000000000000000000000000000000000000";
  const localhostAddress = localhost?.address ?? "0x0000000000000000000000000000000000000000";
  const addressesTs = `/*
  Auto-generated.
  Command: 'npm run genabi'
*/
export const ${CONTRACT_NAME}Addresses = { 
  "11155111": { address: "${sepoliaAddress}", chainId: 11155111, chainName: "sepolia" },
  "31337": { address: "${localhostAddress}", chainId: 31337, chainName: "hardhat" }
} as const;
`;
  fs.writeFileSync(path.join(outdir, `${CONTRACT_NAME}ABI.ts`), abiTs, "utf-8");
  fs.writeFileSync(path.join(outdir, `${CONTRACT_NAME}Addresses.ts`), addressesTs, "utf-8");
  console.log("Generated ABI and Addresses files in ./abi");
}

function main() {
  ensureOutdir();
  const localhost = readDeployment("localhost", 31337, true);
  const sepolia = readDeployment("sepolia", 11155111, true);
  const abiSrc = localhost ?? sepolia;
  if (!abiSrc) {
    console.error(`${line()}No deployments found for localhost or sepolia.${line()}`);
    process.exit(1);
  }
  writeFiles(abiSrc, localhost, sepolia);
}

main();


