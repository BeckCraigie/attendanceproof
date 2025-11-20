# Attendance Proof Contracts (FHEVM)

## Prerequisites
- Node.js 18+
- pnpm / npm / yarn
- An Infura key (for Sepolia)
- A mnemonic with test ETH on Sepolia

## Install
```
pnpm install
```

## Build
```
pnpm build
```

## Localhost (Hardhat FHEVM)
Run a Hardhat node and deploy:
```
npx hardhat node
pnpm deploy:localhost
```

## Sepolia
Set env:
```
export MNEMONIC="test test test test test test test test test test test junk"
export INFURA_API_KEY="YOUR_INFURA_KEY"
export ETHERSCAN_API_KEY="YOUR_ETHERSCAN_KEY"
```
Deploy:
```
pnpm deploy:sepolia
```


