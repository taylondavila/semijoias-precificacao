import type { ReactNode } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import Decimal from 'decimal.js';
import { Icon } from '../Icon';
import type { StoreConfig } from '../api';
import { useCart } from '../cart';
import { brl, whatsappLink } from '../format';
import { useSeo } from '../seo';

function Page({ title, children }: { title: string; children: ReactNode }) {
  const cfg = useOutletContext<StoreConfig | undefined>();
  useSeo(cfg ? `${title} | ${cfg.store_name}` : undefined);
  return (
    <div className="lj-pagina lj-pagina--texto">
      <nav className="lj-trilha" aria-label="Você está em">
        <Link to="/loja"><Icon name="home" /> Início</Link>
        <Icon name="chevron-right" className="lj-trilha__sep" />
        <strong>{title}</strong>
      </nav>
      <h1 className="lj-pagina__titulo">{title}</h1>
      <div className="lj-texto">{children}</div>
    </div>
  );
}

export function Contact() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const wa = whatsappLink(cfg?.whatsapp, cfg?.whatsapp_message ?? '');
  return (
    <Page title="Fale Conosco">
      <p>Estamos aqui para ajudar com dúvidas sobre produtos, pedidos, trocas e presentes.</p>
      <div className="lj-contatos">
        {wa && (
          <a className="lj-contato" href={wa} target="_blank" rel="noopener noreferrer">
            <Icon name="whatsapp" />
            <span><b>WhatsApp</b>Atendimento comercial e suporte a pedidos</span>
          </a>
        )}
        {cfg?.contact_email && (
          <a className="lj-contato" href={`mailto:${cfg.contact_email}`}>
            <Icon name="mail" />
            <span><b>E-mail</b>{cfg.contact_email}</span>
          </a>
        )}
        {cfg?.instagram && (
          <a className="lj-contato" href={`https://instagram.com/${cfg.instagram.replace(/^@/, '')}`} target="_blank" rel="noopener noreferrer">
            <Icon name="instagram" />
            <span><b>Instagram</b>@{cfg.instagram.replace(/^@/, '')}</span>
          </a>
        )}
        {!wa && !cfg?.contact_email && !cfg?.instagram && <p>Os canais de atendimento serão publicados em breve.</p>}
      </div>
    </Page>
  );
}

export function Returns() {
  return (
    <Page title="Trocas e Devoluções">
      <h2>Direito de arrependimento</h2>
      <p>Compras feitas pela internet podem ser canceladas em até 7 (sete) dias corridos após o recebimento, conforme o artigo 49 do Código de Defesa do Consumidor. A peça deve ser devolvida sem sinais de uso, na embalagem original. O valor pago é devolvido pelo mesmo meio de pagamento.</p>
      <h2>Troca por defeito</h2>
      <p>Peças com defeito de fabricação dentro do prazo de garantia são trocadas ou reparadas. Entre em contato informando o número do pedido e fotos do defeito. Danos causados por mau uso, contato com produtos químicos, quedas ou desgaste natural do banho não são cobertos.</p>
      <h2>Como solicitar</h2>
      <p>Fale com nosso atendimento pela página de contato. Enviaremos as instruções de postagem. O frete da devolução por arrependimento ou defeito é por nossa conta.</p>
      <p className="lj-nota">Texto modelo: revise prazos e condições antes de publicar a loja.</p>
    </Page>
  );
}

export function Privacy() {
  return (
    <Page title="Política de Privacidade">
      <p>Respeitamos a sua privacidade e tratamos seus dados pessoais de acordo com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).</p>
      <h2>Quais dados coletamos</h2>
      <p>Nome, e-mail, CPF, telefone e endereço informados no cadastro e no checkout, além do histórico de pedidos. Dados de cartão são digitados diretamente no ambiente seguro do intermediador de pagamento e não ficam armazenados em nossos sistemas.</p>
      <h2>Para que usamos</h2>
      <p>Processar e entregar seus pedidos, emitir documentos fiscais, prestar atendimento e, se você autorizar, enviar novidades e promoções.</p>
      <h2>Compartilhamento</h2>
      <p>Compartilhamos apenas o necessário com intermediadores de pagamento, transportadoras e ferramentas de análise de navegação. Nunca vendemos seus dados.</p>
      <h2>Seus direitos</h2>
      <p>Você pode pedir acesso, correção, portabilidade ou exclusão dos seus dados a qualquer momento pela página de contato.</p>
      <p className="lj-nota">Texto modelo: revise com seu contador ou advogado antes de publicar a loja.</p>
    </Page>
  );
}

export function Terms() {
  return (
    <Page title="Termos de Uso">
      <p>Ao navegar e comprar nesta loja, você concorda com estes termos.</p>
      <h2>Preços e disponibilidade</h2>
      <p>Os preços são exibidos em Real (R$) e podem mudar sem aviso. O valor válido é o confirmado no fechamento do pedido. Produtos sem estoque não podem ser comprados, exceto quando indicado como encomenda.</p>
      <h2>Pedidos</h2>
      <p>Cada pedido recebe um número único. A confirmação acontece após a aprovação do pagamento. Podemos cancelar pedidos com indícios de fraude ou erro evidente de preço, com devolução integral do valor.</p>
      <h2>Imagens</h2>
      <p>As fotos são ilustrativas. Pequenas variações de cor podem ocorrer conforme a tela do dispositivo.</p>
      <p className="lj-nota">Texto modelo: revise antes de publicar a loja.</p>
    </Page>
  );
}

export function Account() {
  return (
    <Page title="Minha Conta">
      <p>A área do cliente, com cadastro, pedidos, endereços e rastreamento, está sendo finalizada e chega nas próximas atualizações da loja.</p>
      <p>Enquanto isso, seus favoritos e seu carrinho ficam salvos neste navegador.</p>
      <p><Link to="/loja/favoritos" className="lj-btn-vinho">Ver meus favoritos</Link></p>
    </Page>
  );
}

export function Tracking() {
  return (
    <Page title="Rastrear Pedido">
      <p>O acompanhamento de pedidos pelo número e código de rastreio chega junto com a área do cliente. Se você já fez um pedido, fale com a gente pela página de contato.</p>
    </Page>
  );
}

/** Enquanto o checkout online não é publicado, o pedido segue pelo WhatsApp com os itens do carrinho. */
export function CheckoutSoon() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const { items, subtotal } = useCart();
  const lines = items.map((i) => `• ${i.qty}x ${i.name} (SKU ${i.sku}) – ${brl(new Decimal(i.price).times(i.qty))}`);
  const msg = `Olá! Quero finalizar este pedido:\n${lines.join('\n')}\nSubtotal: ${brl(subtotal)}`;
  const wa = whatsappLink(cfg?.whatsapp, msg);
  return (
    <Page title="Finalizar Compra">
      <p>O pagamento online (Pix, cartão e boleto) está sendo ativado.</p>
      {wa ? (
        <>
          <p>Você pode concluir seu pedido agora mesmo pelo WhatsApp. A mensagem já vai com os itens do seu carrinho.</p>
          <p><a href={wa} className="lj-btn-vinho" target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" /> Finalizar pelo WhatsApp</a></p>
        </>
      ) : (
        <p>Seu carrinho fica salvo neste navegador até lá.</p>
      )}
      <p><Link to="/loja/carrinho">Voltar ao carrinho</Link></p>
    </Page>
  );
}

export function NotFound() {
  return (
    <div className="lj-vazio lj-vazio--pagina">
      <h1>Página não encontrada</h1>
      <Link to="/loja" className="lj-btn-vinho">Voltar para a loja</Link>
    </div>
  );
}
