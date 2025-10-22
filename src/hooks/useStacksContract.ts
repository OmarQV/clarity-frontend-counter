/**
 * Custom Hook para interactuar con el contrato inteligente de Stacks
 * Maneja la lógica de conexión de wallet, lectura y escritura al contrato
 */

import { useState, useEffect, useCallback } from 'react';
import { connect, showContractCall } from '@stacks/connect';
import { 
  fetchCallReadOnlyFunction, 
  cvToValue, 
  PostConditionMode
} from '@stacks/transactions';
import {
  CONTRACT_ADDRESS,
  CONTRACT_NAME,
  CONTRACT_FUNCTIONS,
  NETWORK,
  POLLING_INTERVAL,
} from '../config/contract';

// Tipos TypeScript
interface UseStacksContractReturn {
  // Estado de la wallet
  userAddress: string | null;
  isConnected: boolean;
  
  // Estado del contador
  count: number | null;
  isLoadingCount: boolean;
  countError: string | null;
  
  // Estado de transacciones
  isTransactionPending: boolean;
  transactionId: string | null;
  transactionError: string | null;
  
  // Balance del usuario
  userBalance: string | null;
  
  // Funciones
  connectWallet: () => void;
  disconnectWallet: () => void;
  incrementCounter: () => Promise<void>;
  refreshCount: () => Promise<void>;
}

/**
 * Hook principal para interactuar con el contrato
 */
export const useStacksContract = (): UseStacksContractReturn => {
  // Estados de la wallet
  const [userAddress, setUserAddress] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [userBalance, setUserBalance] = useState<string | null>(null);
  
  // Estados del contador
  const [count, setCount] = useState<number | null>(null);
  const [isLoadingCount, setIsLoadingCount] = useState(true);
  const [countError, setCountError] = useState<string | null>(null);
  
  // Estados de transacciones
  const [isTransactionPending, setIsTransactionPending] = useState(false);
  const [transactionId, setTransactionId] = useState<string | null>(null);
  const [transactionError, setTransactionError] = useState<string | null>(null);

  /**
   * Obtiene el balance del usuario
   */
  const fetchUserBalance = async (address: string) => {
    try {
      const response = await fetch(`${NETWORK.client.baseUrl}/v2/accounts/${address}?proof=0`);
      const data = await response.json();
      const balance = (parseInt(data.balance) / 1000000).toFixed(6); // Convertir de microSTX a STX
      setUserBalance(balance);
    } catch (error) {
      console.error('Error fetching balance:', error);
    }
  };

  /**
   * Lee el valor actual del contador (función read-only)
   */
  const fetchCount = useCallback(async () => {
    setIsLoadingCount(true);
    setCountError(null);
    
    try {
      const result = await fetchCallReadOnlyFunction({
        contractAddress: CONTRACT_ADDRESS,
        contractName: CONTRACT_NAME,
        functionName: CONTRACT_FUNCTIONS.GET_COUNT,
        functionArgs: [],
        network: NETWORK,
        senderAddress: CONTRACT_ADDRESS,
      });

      // Convertir el resultado de Clarity a JavaScript
      const value = cvToValue(result);
      
      // El resultado es un response, accedemos al valor ok
      if (value && value.value !== undefined) {
        setCount(Number(value.value));
      } else {
        setCount(Number(value));
      }
      
      setIsLoadingCount(false);
    } catch (error) {
      console.error('Error fetching count:', error);
      setCountError('Error al obtener el contador');
      setIsLoadingCount(false);
    }
  }, []);

  /**
   * Polling: Actualiza el contador cada X segundos
   */
  useEffect(() => {
    fetchCount();
    const interval = setInterval(fetchCount, POLLING_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchCount]);

  /**
   * Conecta la wallet del usuario
   */
  const connectWallet = async () => {
    try {
      const result = await connect();
      if (result && result.addresses) {
        const stxAddress = result.addresses.find((addr: any) => addr.symbol === 'STX' || addr.address.startsWith('S'));
        if (stxAddress) {
          setUserAddress(stxAddress.address);
          setIsConnected(true);
          fetchUserBalance(stxAddress.address);
        }
      }
    } catch (error) {
      console.error('Error connecting wallet:', error);
    }
  };

  /**
   * Desconecta la wallet del usuario
   */
  const disconnectWallet = () => {
    setUserAddress(null);
    setIsConnected(false);
    setUserBalance(null);
  };

  /**
   * Ejecuta la función increment del contrato (requiere transacción)
   */
  const incrementCounter = async () => {
    if (!isConnected || !userAddress) {
      setTransactionError('Debes conectar tu wallet primero');
      return;
    }

    setIsTransactionPending(true);
    setTransactionError(null);
    setTransactionId(null);

    try {
      showContractCall({
        contractAddress: CONTRACT_ADDRESS,
        contractName: CONTRACT_NAME,
        functionName: CONTRACT_FUNCTIONS.INCREMENT,
        functionArgs: [],
        network: NETWORK.chainId === 2147483648 ? 'testnet' : 'mainnet',
        postConditionMode: PostConditionMode.Allow,
        postConditions: [],
        onFinish: (data: any) => {
          console.log('Transaction submitted:', data.txId);
          setTransactionId(data.txId);
          setIsTransactionPending(false);
          
          // Actualizar el contador después de unos segundos
          // (dar tiempo a que la transacción se confirme)
          setTimeout(() => {
            fetchCount();
          }, 5000);
        },
        onCancel: () => {
          console.log('Transaction cancelled');
          setIsTransactionPending(false);
          setTransactionError('Transacción cancelada por el usuario');
        },
      });
    } catch (error: any) {
      console.error('Error calling contract:', error);
      setTransactionError(error.message || 'Error al ejecutar la transacción');
      setIsTransactionPending(false);
    }
  };

  /**
   * Refresca manualmente el valor del contador
   */
  const refreshCount = async () => {
    await fetchCount();
  };

  return {
    // Wallet
    userAddress,
    isConnected,
    
    // Contador
    count,
    isLoadingCount,
    countError,
    
    // Transacciones
    isTransactionPending,
    transactionId,
    transactionError,
    
    // Balance
    userBalance,
    
    // Funciones
    connectWallet,
    disconnectWallet,
    incrementCounter,
    refreshCount,
  };
};
