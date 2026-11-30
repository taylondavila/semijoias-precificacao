<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** E-mail da loja virtual (layout único, conteúdo por view). */
class StoreEmail extends Mailable
{
    public function __construct(
        public string $subjectLine,
        public string $template,
        public array $data,
        public array $store,
    ) {}

    public function envelope(): Envelope
    {
        $from = new Address((string) config('mail.from.address'), $this->store['name']);
        $reply = filled($this->store['contact_email'] ?? null) ? [new Address($this->store['contact_email'], $this->store['name'])] : [];

        return new Envelope(from: $from, replyTo: $reply, subject: $this->subjectLine);
    }

    public function content(): Content
    {
        return new Content(view: 'emails.'.$this->template, with: [...$this->data, 'store' => $this->store, 'subject' => $this->subjectLine]);
    }
}
