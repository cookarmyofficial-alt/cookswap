'use strict';
(async () => {
  const E = window.ethers;
  const $ = id => document.getElementById(id);
  const status = text => { $('status').textContent = text; };
  const reserveAbi = [
    'function balanceOf(address) view returns(uint256)',
    'function allowance(address,address) view returns(uint256)',
    'function approve(address,uint256) returns(bool)'
  ];
  const rpcUrl = 'https://rpc.cookscan.net/evm';
  const factoryHash = '0xc4d5542b53a8b779595a20a8ddd60e58a6c49d3c3decc2df83ced1c69c8ca807';
  const pendingKey = 'cookswap:cusd-deployment-hash';
  let wallet, config, rpc, deployed = false, busy = false, pendingHash = '';
  try {
    const saved = localStorage.getItem(pendingKey);
    if (/^0x[0-9a-f]{64}$/i.test(saved || '')) pendingHash = saved;
  } catch {}
  function setPending(hash) {
    pendingHash = hash;
    try {
      if (hash) localStorage.setItem(pendingKey, hash);
      else localStorage.removeItem(pendingKey);
    } catch {}
    buttons();
  }
  const format = value => E.formatUnits(value, 6);
  function buttons() {
    $('deploy').disabled = busy || deployed || Boolean(pendingHash);
    $('deployment-tx').hidden = !pendingHash;
    if (pendingHash) {
      $('deployment-tx').href = 'https://blockscout.cookscan.net/tx/' + pendingHash;
      $('deployment-tx').textContent = pendingHash;
    }
    $('submit').disabled = busy || !deployed || !wallet;
    $('connect').disabled = busy;
    $('convert').hidden = !deployed;
  }
  async function refresh() {
    const code = await rpc.getCode(config.address);
    deployed = code !== '0x';
    if (deployed && E.keccak256(code) !== config.runtimeHash) {
      deployed = false;
      throw Error('CUSD contract code does not match the verified deployment.');
    }
    buttons();
    if (!deployed) return;
    if (pendingHash) setPending('');
    const token = new E.Contract(config.address, config.abi, rpc);
    const reserve = new E.Contract(config.reserve, reserveAbi, rpc);
    const [locked, supply] = await Promise.all([token.reserves(), token.totalSupply()]);
    $('reserves').textContent = format(locked) + ' USDC locked · ' + format(supply) + ' CUSD issued';
    if (wallet) {
      const address = await wallet.getAddress();
      const [usdc, cusd] = await Promise.all([reserve.balanceOf(address), token.balanceOf(address)]);
      $('balances').textContent = 'Wallet balance · ' + format(usdc) + ' USDC · ' + format(cusd) + ' CUSD';
    } else $('balances').textContent = '';
  }
  async function checkDeployment() {
    if (!pendingHash || deployed) return;
    try {
      await refresh();
      if (deployed) { status('CUSD is deployed and ready to convert.'); return; }
      const receipt = await rpc.getTransactionReceipt(pendingHash);
      if (receipt?.status === 0) {
        setPending('');
        status('The deployment transaction reverted. You can retry.');
        return;
      }
      if (receipt?.status === 1 && await rpc.getBlockNumber() >= receipt.blockNumber + 5) {
        const codeAtConfirmation = await rpc.getCode(config.address, receipt.blockNumber);
        if (codeAtConfirmation === '0x') {
          setPending('');
          status('Factory call confirmed without creating CUSD. You can retry the deployment.');
          return;
        }
      }
      status(receipt ? 'Transaction confirmed. Checking the CUSD contract on Cookchain…' : 'Waiting for the deployment transaction on Cookchain…');
    } catch {
      status('Cookchain RPC temporarily unavailable. Checking again automatically…');
    }
    if (pendingHash) setTimeout(checkDeployment, 5000);
  }
  async function connect() {
    const provider = window.ethereum;
    if (!provider) throw Error('Open this page with an EVM wallet such as MetaMask.');
    const id = E.toQuantity(config.chainId);
    await provider.request({ method:'eth_requestAccounts' });
    try {
      await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:id}]});
    } catch (error) {
      if (Number(error.code ?? error.data?.originalError?.code) !== 4902) throw error;
      await provider.request({method:'wallet_addEthereumChain',params:[{
        chainId:id,chainName:'Cookchain',nativeCurrency:{name:'COOK',symbol:'COOK',decimals:18},
        rpcUrls:[rpcUrl],blockExplorerUrls:['https://cookscan.net']
      }]});
      await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:id}]});
    }
    wallet = await new E.BrowserProvider(provider, 'any').getSigner();
    await checkWallet(wallet);
    $('connect').textContent = 'Wallet connected';
    return wallet;
  }
  async function checkWallet(signer) {
    const chain = await window.ethereum.request({method:'eth_chainId'});
    const [account] = await window.ethereum.request({method:'eth_accounts'});
    if (BigInt(chain) !== BigInt(config.chainId) || account?.toLowerCase() !== signer.address.toLowerCase()) {
      throw Error('Wallet or network changed. Reconnect to Cookchain.');
    }
  }
  async function run(action) {
    if (busy) return;
    busy = true;
    buttons();
    try { await action(); }
    catch (error) { status(error.shortMessage || error.message); }
    finally { busy = false; buttons(); }
  }
  try {
    const response = await fetch('./cusd-deployment.json?v=1');
    if (!response.ok) throw Error('CUSD configuration unavailable.');
    config = await response.json();
    if (config.chainId !== 20261001 || config.reserve.toLowerCase() !== '0xa28324ec703c1620ae798b1cd540bb90a2712d4a' ||
        E.getCreate2Address(config.singleton, config.salt, E.keccak256(config.initCode)) !== config.address) {
      throw Error('Unexpected CUSD configuration.');
    }
    $('address').textContent = config.address;
    rpc = new E.JsonRpcProvider(rpcUrl, config.chainId, { batchMaxCount:1 });
    await refresh();
    status(deployed ? 'Connect your wallet to convert.' : 'CUSD deployment is pending.');
    $('deploy').hidden = new URLSearchParams(location.search).get('deploy') !== '1';
    if (pendingHash) void checkDeployment();
    $('connect').onclick = () => run(async () => { await connect(); await refresh(); status(deployed ? 'Ready.' : 'CUSD deployment is pending.'); });
    $('deploy').onclick = () => run(async () => {
      const signer = wallet || await connect();
      await refresh();
      if (deployed) { status('CUSD is already deployed.'); return; }
      if (E.keccak256(await rpc.getCode(config.singleton)) !== factoryHash) throw Error('Unexpected CREATE2 factory code.');
      const factory = new E.Contract(config.singleton, ['function deploy(bytes,bytes32) returns(address)'], signer);
      const readFactory = factory.connect(rpc);
      const args = [config.initCode, config.salt];
      const sender = {from: signer.address};
      const estimate = await readFactory.deploy.estimateGas(...args, sender);
      const gasLimit = (estimate * 125n + 99n) / 100n;
      if (await readFactory.deploy.staticCall(...args, {...sender, gasLimit}) !== config.address) {
        throw Error('Deployment simulation failed.');
      }
      await checkWallet(signer);
      status('Confirm the deployment in your wallet. Set the gas limit to at least ' + gasLimit.toString() + '.');
      const transaction = await factory.deploy.populateTransaction(...args);
      const hash = await window.ethereum.request({
        method: 'eth_sendTransaction',
        params: [{from: signer.address, to: config.singleton, data: transaction.data, gas: E.toQuantity(gasLimit)}]
      });
      setPending(hash);
      await checkDeployment();
    });
    $('convert').onsubmit = event => {
      event.preventDefault();
      void run(async () => {
        const signer = wallet || await connect();
        await checkWallet(signer);
        if (!deployed) throw Error('CUSD deployment is pending.');
        const amount = E.parseUnits($('amount').value.trim(), 6);
        if (amount <= 0n) throw Error('Enter an amount above zero.');
        const token = new E.Contract(config.address, config.abi, signer);
        const reserve = new E.Contract(config.reserve, reserveAbi, signer);
        const deposit = $('direction').value === 'deposit';
        const source = deposit ? reserve : token;
        if (await source.balanceOf(signer.address) < amount) throw Error('Insufficient balance.');
        if (deposit && await reserve.allowance(signer.address, config.address) < amount) {
          status('Approve the USDC amount in your wallet.');
          await checkWallet(signer);
          await (await reserve.approve(config.address, amount)).wait();
        }
        const action = deposit ? token.deposit : token.redeem;
        await action.staticCall(amount);
        await checkWallet(signer);
        status('Confirm conversion in your wallet.');
        await (await action(amount)).wait();
        await refresh();
        status('Confirmed · ' + format(amount) + (deposit ? ' CUSD received.' : ' USDC received.'));
      });
    };
    window.ethereum?.on?.('accountsChanged', () => { wallet = null; $('balances').textContent = ''; $('connect').textContent = 'Connect wallet'; buttons(); });
    window.ethereum?.on?.('chainChanged', () => { wallet = null; $('balances').textContent = ''; $('connect').textContent = 'Connect wallet'; buttons(); });
  } catch (error) { status(error.shortMessage || error.message); }
})();
