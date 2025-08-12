import axios, { AxiosResponse } from 'axios';
import { WhatsAppMessage, WhatsAppResponse, InstanciaWhatsApp } from '../types';

export class WhatsAppService {
  private baseUrl: string;

  constructor() {
    this.baseUrl = process.env.WHATSAPP_API_URL || '';
  }

  async sendMessage(
    instancia: InstanciaWhatsApp, 
    phone: string, 
    message: string
  ): Promise<WhatsAppResponse> {
    try {
      // Encontrar o formato válido do telefone
      const validPhone = await this.findValidPhoneFormat(instancia, phone);
      if (!validPhone) {
        throw new Error(`Nenhum formato válido encontrado para o número ${phone}`);
      }
      
      const payload: WhatsAppMessage = {
        Phone: validPhone,
        Body: message
      };

      // Verificar se a URL já contém o endpoint
      let url = instancia.inwpp_api_url || '';
      if (!url.endsWith('/chat/send/text')) {
        url = `${url}/chat/send/text`;
      }
      const headers = {
        'Content-Type': 'application/json',
        ...(instancia.inwpp_token && { 'token': instancia.inwpp_token })
      };

      const response: AxiosResponse<WhatsAppResponse> = await axios.post(
        url,
        payload,
        {
          headers,
          timeout: 30000 // 30 segundos de timeout
        }
      );

      console.log('✅ Response recebida:', JSON.stringify(response.data, null, 2));
      return response.data;
    } catch (error: any) {
      console.error('❌ === ERRO DETALHADO ===');
      console.error('❌ Mensagem de erro:', error.message);
      console.error('❌ Status code:', error.response?.status);
      console.error('❌ Response data:', error.response?.data);
      console.error('❌ URL tentada:', error.config?.url);
      console.error('❌ ======================');
      throw new Error(`Falha ao enviar mensagem: ${error.message}`);
    }
  }

  private async validatePhoneNumber(instancia: InstanciaWhatsApp, phone: string): Promise<boolean> {
    try {
      console.log(`🔍 Validando número ${phone} no WhatsApp...`);
      
      // Verificar se a URL já contém o endpoint
      let url = instancia.inwpp_api_url || '';
      if (!url.endsWith('/user/check')) {
        url = `${url}/user/check`;
      }
      const headers = {
        'Content-Type': 'application/json',
        ...(instancia.inwpp_token && { 'token': instancia.inwpp_token })
      };

      const payload = {
        Phone: [phone]
      };

      const response = await axios.post(url, payload, {
        headers,
        timeout: 10000 // 10 segundos de timeout para validação
      });

      if (response.data.success && response.data.data?.Users?.length > 0) {
        const user = response.data.data.Users[0];
        const isValid = user.IsInWhatsapp === true;
        
        console.log(`📱 Validação do número ${phone}: ${isValid ? '✅ Válido' : '❌ Inválido'}`);
        if (user.VerifiedName) {
          console.log(`👤 Nome verificado: ${user.VerifiedName}`);
        }
        
        return isValid;
      }
      
      console.log(`❌ Número ${phone}: Resposta inválida da API`);
      return false;
    } catch (error: any) {
      console.error(`❌ Erro ao validar número ${phone}:`, error.message);
      // Se não conseguir validar, retorna true para não bloquear o envio
      // (melhor tentar enviar do que não enviar por erro de validação)
      return true;
    }
  }

  private async validatePhoneNumberWithDetails(instancia: InstanciaWhatsApp, phone: string): Promise<{ format: string; isValid: boolean; verifiedName?: string }> {
    try {
      console.log(`🔍 Validando número ${phone} no WhatsApp...`);
      
      // Verificar se a URL já contém o endpoint
      let url = instancia.inwpp_api_url || '';
      if (!url.endsWith('/user/check')) {
        url = `${url}/user/check`;
      }
      
      const headers = {
        'Content-Type': 'application/json',
        ...(instancia.inwpp_token && { 'token': instancia.inwpp_token })
      };

      const payload = {
        Phone: [phone]
      };

      const response = await axios.post(url, payload, {
        headers,
        timeout: 10000 // 10 segundos de timeout para validação
      });

      if (response.data.success && response.data.data?.Users?.length > 0) {
        const user = response.data.data.Users[0];
        const isValid = user.IsInWhatsapp === true;
        
        console.log(`📱 Validação do número ${phone}: ${isValid ? '✅ Válido' : '❌ Inválido'}`);
        if (user.VerifiedName) {
          console.log(`👤 Nome verificado: ${user.VerifiedName}`);
        }
        
        return {
          format: phone,
          isValid,
          verifiedName: user.VerifiedName || undefined
        };
      }
      
      console.log(`❌ Número ${phone}: Resposta inválida da API`);
      return {
        format: phone,
        isValid: false
      };
    } catch (error: any) {
      console.error(`❌ Erro ao validar número ${phone}:`, error.message);
      // Se não conseguir validar, retorna true para não bloquear o envio
      // (melhor tentar enviar do que não enviar por erro de validação)
      return {
        format: phone,
        isValid: true
      };
    }
  }

  private cleanPhone(phone: string): string {
    // Verifica se o telefone é válido
    if (!phone || typeof phone !== 'string') {
      throw new Error('Telefone inválido ou não fornecido');
    }
    
    // Remove todos os caracteres não numéricos
    let cleaned = phone.replace(/\D/g, '');
    
    // Verifica se ainda há números após a limpeza
    if (!cleaned || cleaned.length < 10) {
      throw new Error(`Telefone inválido após limpeza: ${phone}`);
    }
    
    // Se não começar com 55 (código do Brasil), adiciona
    if (!cleaned.startsWith('55')) {
      cleaned = '55' + cleaned;
    }
    
    // Garante que tenha o formato correto para WhatsApp
    return cleaned;
  }

  private async findValidPhoneFormat(instancia: InstanciaWhatsApp, phone: string): Promise<string | null> {
    try {
      // Remove caracteres não numéricos
      let cleaned = phone.replace(/\D/g, '');
      
      if (!cleaned || cleaned.length < 10) {
        return null;
      }
      
      // Lista de possíveis formatos para testar
      const possibleFormats: string[] = [];
      
      // Se não começar com 55, adiciona
      if (!cleaned.startsWith('55')) {
        possibleFormats.push('55' + cleaned);
      } else {
        possibleFormats.push(cleaned);
      }
      
      // Se tem 11 dígitos (com DDD), tenta remover o 9
      if (cleaned.length === 11 && cleaned.startsWith('55')) {
        const without9 = '55' + cleaned.substring(2, 4) + cleaned.substring(5);
        possibleFormats.push(without9);
      }
      
      // Se tem 10 dígitos (sem 9), tenta adicionar o 9
      if (cleaned.length === 10 && cleaned.startsWith('55')) {
        const with9 = '55' + cleaned.substring(2, 4) + '9' + cleaned.substring(5);
        possibleFormats.push(with9);
      }
      
      console.log(`🔍 Testando formatos para ${phone}:`, possibleFormats);
      
      // Testa cada formato e coleta resultados
      const validationResults: { format: string; isValid: boolean; verifiedName?: string }[] = [];
      
      for (const format of possibleFormats) {
        const result = await this.validatePhoneNumberWithDetails(instancia, format);
        validationResults.push(result);
      }
      
      // Filtra apenas os formatos válidos
      const validFormats = validationResults.filter(r => r.isValid);
      
      if (validFormats.length === 0) {
        console.log(`❌ Nenhum formato válido encontrado para ${phone}`);
        return null;
      }
      
      if (validFormats.length === 1) {
        console.log(`✅ Formato válido único encontrado: ${validFormats[0].format}`);
        if (validFormats[0].verifiedName) {
          console.log(`👤 Nome verificado: ${validFormats[0].verifiedName}`);
        }
        return validFormats[0].format;
      }
      
      // Se há múltiplos formatos válidos, escolhe o que tem nome verificado
      const withVerifiedName = validFormats.find(f => f.verifiedName);
      if (withVerifiedName) {
        console.log(`✅ Formato com nome verificado escolhido: ${withVerifiedName.format} (${withVerifiedName.verifiedName})`);
        return withVerifiedName.format;
      }
      
      // Se nenhum tem nome verificado, escolhe o primeiro (formato original)
      const originalFormat = validFormats.find(f => f.format === cleaned || f.format === '55' + cleaned);
      if (originalFormat) {
        console.log(`✅ Formato original escolhido: ${originalFormat.format}`);
        return originalFormat.format;
      }
      
      // Último recurso: primeiro formato válido
      console.log(`⚠️ Múltiplos formatos válidos, usando o primeiro: ${validFormats[0].format}`);
      return validFormats[0].format;
      
    } catch (error) {
      console.error(`❌ Erro ao buscar formato válido para ${phone}:`, error);
      return null;
    }
  }

  generateMessage(clienteName: string, lojFantasia: string): string {
    const firstName = (clienteName || '').trim().split(/\s+/)[0] || '';
    return `Olá ${firstName}, tudo bem?
🔔 Identificamos parcelas pendentes no seu cartão SENFF.

👉 Com um simples agendamento, você pode evitar medidas de cobrança, desbloquear seu cartão e voltar a usar seus benefícios normalmente 💳✅

📆 Vamos definir juntos o melhor prazo para pagamento?
Basta responder esta mensagem e daremos sequência no seu atendimento de forma rápida e sem burocracia`;
  }

  async delay(min: number, max: number): Promise<void> {
    const delay = this.getRandomDelay(min, max);
    console.log(`⏳ Aguardando ${delay}ms antes do próximo envio...`);
    return new Promise(resolve => setTimeout(resolve, delay));
  }

  getRandomDelay(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
}