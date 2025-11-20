import "@fhevm/hardhat-plugin";
import "@nomicfoundation/hardhat-ethers";
import "@nomicfoundation/hardhat-chai-matchers";
import "@nomicfoundation/hardhat-verify";
import "hardhat-deploy";
import "hardhat-gas-reporter";
import type { HardhatUserConfig } from "hardhat/config";

const MNEMONIC = process.env.MNEMONIC ?? "test test test test test test test test test test test junk";
const INFURA_API_KEY = process.env.INFURA_API_KEY ?? "YOUR_INFURA_KEY";
const ETHERSCAN_API_KEY = process.env.ETHERSCAN_API_KEY ?? "";
const PRIVATE_KEY = process.env.PRIVATE_KEY;
const SEPOLIA_RPC = process.env.SEPOLIA_RPC;

const config: HardhatUserConfig = {
  defaultNetwork: "hardhat",
  namedAccounts: {
    deployer: 0
  },
  etherscan: {
    apiKey: {
      sepolia: ETHERSCAN_API_KEY
    }
  },
  gasReporter: {
    enabled: false,
    currency: "USD"
  },
  networks: {
    hardhat: {
      chainId: 31337,
      accounts: {
        mnemonic: MNEMONIC
      }
    },
    localhost: {
      chainId: 31337,
      url: "http://127.0.0.1:8545",
      accounts: {
        mnemonic: MNEMONIC,
        path: "m/44'/60'/0'/0/",
        count: 10
      }
    },
    sepolia: {
      chainId: 11155111,
      url: SEPOLIA_RPC ?? `https://sepolia.infura.io/v3/${INFURA_API_KEY}`,
      accounts: PRIVATE_KEY
        ? [PRIVATE_KEY]
        : {
            mnemonic: MNEMONIC,
            path: "m/44'/60'/0'/0/",
            count: 10
          }
    }
  },
  paths: {
    sources: "contracts",
    artifacts: "artifacts",
    cache: "cache",
    tests: "test",
    deployments: "deployments"
  },
  solidity: {
    version: "0.8.27",
    settings: {
      optimizer: {
        enabled: true,
        runs: 800
      },
      evmVersion: "cancun",
      metadata: {
        bytecodeHash: "none"
      }
    }
  },
  typechain: {
    outDir: "types",
    target: "ethers-v6"
  }
};

export default config;


