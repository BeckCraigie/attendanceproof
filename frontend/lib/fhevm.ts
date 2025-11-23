import { BrowserProvider, JsonRpcSigner, JsonRpcProvider, Contract, ethers } from "ethers";
import { AttendanceProofABI } from "@/abi/AttendanceProofABI";
import { AttendanceProofAddresses } from "@/abi/AttendanceProofAddresses";
import precompiled from "@/lib/precompiled-fhevm-core-contracts-addresses.json";

type RelayerInstance = any;
type MockInstance = any;

export type FhevmInstance = RelayerInstance | MockInstance;

const SDK_CDN_URL = "https://cdn.zama.org/relayer-sdk-js/0.3.0-5/relayer-sdk-js.umd.cjs";
const SDK_LOCAL_URL = "/relayer-sdk-js.umd.cjs";

export async function getChainId(provider: BrowserProvider | JsonRpcProvider): Promise<number> {
  const network = await provider.getNetwork();
  return Number(network.chainId);
}

export function getAttendanceProofAddress(chainId: number): `0x${string}` | undefined {
  const entry = (AttendanceProofAddresses as any)[String(chainId)];
  return entry?.address && entry.address !== ethers.ZeroAddress ? entry.address : undefined;
}

async function loadRelayerSdkBundle(): Promise<any> {
  if (typeof window === "undefined") {
    // On server, fallback to dynamic import of bundle (for types), though browser path uses UMD
    // Note: real SDK usage happens on client side only.
    const m = await import("@zama-fhe/relayer-sdk/bundle");
    return m as any;
  }
  const g = globalThis as any;
  if (g.RelayerSDKBundle) return g.RelayerSDKBundle;
  // inject UMD script
  const tryLoad = (src: string) =>
    new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.type = "text/javascript";
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load SDK from ${src}`));
      document.head.appendChild(s);
    });
  try {
    await tryLoad(SDK_CDN_URL);
  } catch {
    // fallback to local
    await tryLoad(SDK_LOCAL_URL);
  }
  // Try known global names exposed by UMD; some builds may not attach RelayerSDKBundle
  if (g.RelayerSDKBundle) return g.RelayerSDKBundle;
  if (g.RelayerSDK) return g.RelayerSDK;
  try {
    // Fallback: dynamic import ESM bundle within Next.js environment
    const m = await import("@zama-fhe/relayer-sdk/bundle");
    return m as any;
  } catch (e) {
    throw new Error("RelayerSDKBundle not available after script load");
  }
}

export async function createFhevmInstance(provider: BrowserProvider | JsonRpcProvider): Promise<FhevmInstance> {
  const chainId = await getChainId(provider);
  if (chainId === 31337) {
    // Use a direct JsonRpcProvider to call custom mock RPCs (MetaMask blocks them)
    const localRpcUrl = "http://127.0.0.1:8545";
    const jsonRpc = new JsonRpcProvider(localRpcUrl);
    // Ensure local Hardhat node exposes FHEVM mock relayer RPC methods
    try {
      await jsonRpc.send("fhevm_relayer_metadata", []);
    } catch (e: any) {
      const msg =
        "FHEVM mock RPC not available on http://127.0.0.1:8545. Start Hardhat with @fhevm/hardhat-plugin.\n" +
        "Fix:\n" +
        "  cd action/contracts && npx hardhat node\n" +
        "Keep it running, then refresh the dapp.";
      console.error(msg, e);
      throw new Error(msg);
    }
    const { MockFhevmInstance } = await import("@fhevm/mock-utils");
    // Prefer dynamic metadata from the node to avoid address mismatch
    let meta: any;
    try {
      meta = await jsonRpc.send("fhevm_relayer_metadata", []);
    } catch {}
    const acl = meta?.ACLAddress ?? (precompiled as any).ACLAddress;
    const iv = meta?.InputVerifierAddress ?? (precompiled as any).InputVerifierAddress;
    const kms = meta?.KMSVerifierAddress ?? (precompiled as any).KMSVerifierAddress;
    if (!kms || typeof kms !== "string") {
      throw new Error("KMSVerifierAddress missing from relayer metadata and precompiled addresses");
    }
    // Dynamically fetch EIP712 domain to get verifying contract for input verification
    let verifyingContractAddressInputVerification: `0x${string}` | undefined = (precompiled as any).VerifyingContractAddressInputVerification;
    try {
      const inputVerifierContract = new Contract(
        iv as `0x${string}`,
        [
          "function eip712Domain() external view returns (bytes1, string, string, uint256, address, bytes32, uint256[])",
        ],
        jsonRpc
      );
      const domain = await inputVerifierContract.eip712Domain();
      const addr = domain[4] as string;
      if (addr && addr.startsWith("0x")) {
        verifyingContractAddressInputVerification = addr as `0x${string}`;
      }
    } catch (e) {
      console.warn("Failed to query InputVerifier eip712Domain, falling back to precompiled mapping", e);
    }
    const gatewayChainId: number =
      (meta?.gatewayChainId as number) ??
      (meta?.chainId as number) ??
      55815;
    const instance = await (MockFhevmInstance as any).create(
      jsonRpc as any,
      jsonRpc as any,
      {
        aclContractAddress: acl,
        inputVerifierContractAddress: iv,
        kmsContractAddress: kms,
        verifyingContractAddressDecryption: (precompiled as any).VerifyingContractAddressDecryption,
        verifyingContractAddressInputVerification,
        chainId,
        gatewayChainId,
      },
      {
        inputVerifierProperties: {},
        kmsVerifierProperties: {},
      }
    );
    return instance;
  }
  const bundle = await loadRelayerSdkBundle();
  await bundle.initSDK();
  const networkConfig = bundle.ZamaEthereumConfig ?? bundle.SepoliaConfig;
  const instance = await bundle.createInstance({
    ...networkConfig,
    network: (globalThis as any).ethereum ?? provider,
  });
  return instance;
}

export function getContract(address: `0x${string}`, signerOrProvider: JsonRpcSigner | BrowserProvider | JsonRpcProvider) {
  return new Contract(address, AttendanceProofABI.abi as any, signerOrProvider as any);
}

export async function encryptAttendance(instance: FhevmInstance, contractAddress: `0x${string}`, userAddress: `0x${string}`, inArea: boolean, inTime: boolean) {
  const input = instance.createEncryptedInput(contractAddress, userAddress);
  input.addBool(inArea);
  input.addBool(inTime);
  const enc = await input.encrypt();
  return enc as { handles: string[]; inputProof: string };
}

export async function userDecryptBoolean(instance: FhevmInstance, contractAddress: `0x${string}`, handle: string, signer: JsonRpcSigner): Promise<boolean> {
  // helper to coerce any relayer return to boolean
  const coerceBoolean = (v: any): boolean => {
    if (typeof v === "boolean") return v;
    if (typeof v === "string") {
      const s = v.toLowerCase();
      if (s === "true" || s === "1") return true;
      if (s === "false" || s === "0") return false;
    }
    if (typeof v === "number") return v !== 0;
    if (typeof v === "bigint") return v !== 0n;
    return Boolean(v);
  };
  try {
    if (instance.userDecrypt) {
      const pkpair = instance.generateKeypair();
      const eip712 = instance.createEIP712(pkpair.publicKey, [contractAddress], Math.floor(Date.now()/1000), 365);
      const signature = await signer.signTypedData(eip712.domain, { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification }, eip712.message);
      const res = await instance.userDecrypt(
        [{ handle, contractAddress }],
        pkpair.privateKey,
        pkpair.publicKey,
        signature,
        [contractAddress],
        await signer.getAddress(),
        eip712.message.startTimestamp,
        // IMPORTANT: the field name is durationDays in the EIP-712 message
        (eip712.message as any).durationDays
      );
      const out = res[handle];
      return coerceBoolean(out);
    }
  } catch (e) {
    console.warn("userDecrypt failed, trying publicDecrypt fallback:", e);
  }
  // Fallback to public decryption (mock environment)
  try {
    const res = await instance.publicDecrypt([handle]);
    const v = res[handle];
    return coerceBoolean(v);
  } catch (e2) {
    console.error("Both userDecrypt and publicDecrypt failed:", e2);
    // Last resort: return false to avoid crash
    return false;
  }
}

export async function userDecryptUint(instance: FhevmInstance, contractAddress: `0x${string}`, handle: string, signer: JsonRpcSigner): Promise<bigint> {
  try {
    if (instance.userDecrypt) {
      const pkpair = instance.generateKeypair();
      const eip712 = instance.createEIP712(pkpair.publicKey, [contractAddress], Math.floor(Date.now()/1000), 365);
      const signature = await signer.signTypedData(eip712.domain, { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification }, eip712.message);
      const res = await instance.userDecrypt(
        [{ handle, contractAddress }],
        pkpair.privateKey,
        pkpair.publicKey,
        signature,
        [contractAddress],
        await signer.getAddress(),
        eip712.message.startTimestamp,
        (eip712.message as any).durationDays
      );
      const v = res[handle];
      if (typeof v === "bigint") return v;
      return BigInt(v);
    }
  } catch (e) {
    console.warn("userDecrypt failed, trying publicDecrypt fallback:", e);
  }
  try {
    const res = await instance.publicDecrypt([handle]);
    const v = res[handle];
    return typeof v === "bigint" ? v : BigInt(v ?? 0);
  } catch (e2) {
    console.error("Both userDecrypt and publicDecrypt failed:", e2);
    return 0n;
  }
}


