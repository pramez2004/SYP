--
-- Name: orders_orderitem; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders_orderitem (
    id bigint NOT NULL,
    product_name character varying(200) NOT NULL,
    unit_price numeric(10,2) NOT NULL,
    quantity integer NOT NULL,
    line_total numeric(10,2) NOT NULL,
    order_id bigint NOT NULL,
    product_id bigint,
    reservation_state character varying(8),
    CONSTRAINT orders_orderitem_quantity_check CHECK ((quantity >= 0)),
    CONSTRAINT orders_valid_stock_reservation CHECK (((reservation_state IS NULL) OR ((product_id IS NOT NULL) AND (quantity > 0) AND ((reservation_state)::text = ANY (ARRAY[('reserved'::character varying)::text, ('released'::character varying)::text, ('consumed'::character varying)::text])))))
);


--
-- Name: orders_orderriderlocation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders_orderriderlocation (
    order_id bigint NOT NULL,
    assignment uuid NOT NULL,
    customer_revision bigint NOT NULL,
    rider_revision bigint NOT NULL,
    latitude numeric(9,6) NOT NULL,
    longitude numeric(9,6) NOT NULL,
    sampled_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone NOT NULL,
    source character varying(6) NOT NULL,
    CONSTRAINT orders_orderriderlocation_customer_revision_check CHECK ((customer_revision >= 0)),
    CONSTRAINT orders_orderriderlocation_rider_revision_check CHECK ((rider_revision >= 0)),
    CONSTRAINT orders_rider_fix_coordinate_bounds CHECK (((latitude >= ('-90'::integer)::numeric) AND (latitude <= (90)::numeric) AND ((longitude >= ('-180'::integer)::numeric) AND (longitude <= (180)::numeric)))),
    CONSTRAINT orders_rider_fix_source CHECK (((source)::text = ANY (ARRAY[('device'::character varying)::text, ('demo'::character varying)::text])))
);


--
-- Name: orders_paymenttransaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders_paymenttransaction (
    id bigint NOT NULL,
    transaction_uuid character varying(64) NOT NULL,
    gateway character varying(20) NOT NULL,
    amount numeric(10,2) NOT NULL,
    status character varying(20) NOT NULL,
    gateway_ref_id character varying(120) NOT NULL,
    pidx character varying(120) NOT NULL,
    raw_response jsonb NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    user_id bigint NOT NULL,
    initiation_claim uuid,
    initiation_claimed_at timestamp with time zone,
    initiation_outcome character varying(24) NOT NULL,
    initiation_outcome_at timestamp with time zone,
    initiation_state character varying(11),
    checkout_id bigint,
    CONSTRAINT orders_khalti_initiation_shape CHECK ((((initiation_claim IS NULL) AND (initiation_claimed_at IS NULL) AND ((initiation_outcome)::text = ''::text) AND (initiation_outcome_at IS NULL) AND (initiation_state IS NULL) AND ((checkout_id IS NULL) OR ((gateway)::text = 'esewa'::text))) OR ((checkout_id IS NOT NULL) AND ((gateway)::text = 'khalti'::text) AND (initiation_state IS NOT NULL) AND (((initiation_claim IS NULL) AND (initiation_claimed_at IS NULL) AND ((initiation_outcome)::text = ''::text) AND (initiation_outcome_at IS NULL) AND ((initiation_state)::text = 'not_started'::text) AND ((pidx)::text = ''::text)) OR ((initiation_claim IS NOT NULL) AND (initiation_claimed_at IS NOT NULL) AND ((initiation_outcome)::text = ''::text) AND (initiation_outcome_at IS NULL) AND ((initiation_state)::text = 'dispatching'::text) AND ((pidx)::text = ''::text)) OR ((initiation_claim IS NOT NULL) AND (initiation_claimed_at IS NOT NULL) AND ((initiation_outcome)::text = ANY (ARRAY[('ambiguous'::character varying)::text, ('binding_conflict'::character varying)::text, ('persistence_failure'::character varying)::text])) AND (initiation_outcome_at IS NOT NULL) AND ((initiation_state)::text = 'uncertain'::text) AND ((pidx)::text = ''::text)) OR ((initiation_claim IS NOT NULL) AND (initiation_claimed_at IS NOT NULL) AND ((initiation_outcome)::text = ''::text) AND (initiation_outcome_at IS NOT NULL) AND ((initiation_state)::text = 'ready'::text) AND (NOT ((pidx)::text = ''::text)))))))
);


--
-- Name: pandits_panditbooking; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pandits_panditbooking (
    id bigint NOT NULL,
    booking_code character varying(32) NOT NULL,
    custom_ritual_name character varying(200) NOT NULL,
    booking_type character varying(20) NOT NULL,
    service_mode character varying(20) NOT NULL,
    preferred_date_ad date NOT NULL,
    preferred_date_bs character varying(40) NOT NULL,
    time_slot character varying(20) NOT NULL,
    confirmed_date_ad date,
    confirmed_sait_note character varying(255) NOT NULL,
    city character varying(100) NOT NULL,
    address character varying(255) NOT NULL,
    customer_phone character varying(20) NOT NULL,
    notes text NOT NULL,
    quoted_fee numeric(10,2),
    platform_commission_rate numeric(5,2) NOT NULL,
    platform_commission_amount numeric(10,2) NOT NULL,
    pandit_payout_amount numeric(10,2) NOT NULL,
    advance_amount numeric(10,2) NOT NULL,
    payment_method character varying(20) NOT NULL,
    is_paid boolean NOT NULL,
    status character varying(20) NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone,
    customer_id bigint NOT NULL,
    festival_id bigint,
    life_ritual_id bigint,
    pandit_id bigint NOT NULL,
    accepted_at timestamp with time zone,
    customer_confirmed_at timestamp with time zone,
    hold_expires_at timestamp with time zone,
    request_fingerprint character varying(64) NOT NULL,
    request_key uuid,
    review_required_at timestamp with time zone,
    scheduled_end_at timestamp with time zone,
    scheduled_start_at timestamp with time zone,
    service_declared_at timestamp with time zone,
    CONSTRAINT pandit_booking_canonical_status CHECK (((scheduled_start_at IS NULL) OR ((accepted_at IS NULL) AND (completed_at IS NULL) AND (customer_confirmed_at IS NULL) AND (service_declared_at IS NULL) AND ((status)::text = ANY (ARRAY[('requested'::character varying)::text, ('declined'::character varying)::text]))) OR ((accepted_at IS NOT NULL) AND (completed_at IS NULL) AND (customer_confirmed_at IS NULL) AND (service_declared_at IS NULL) AND ((status)::text = 'consulted'::text)) OR ((completed_at IS NULL) AND (customer_confirmed_at IS NOT NULL) AND ((status)::text = 'confirmed'::text)) OR ((completed_at IS NOT NULL) AND ((status)::text = 'completed'::text)) OR ((completed_at IS NULL) AND (service_declared_at IS NULL) AND ((status)::text = 'cancelled'::text)))),
    CONSTRAINT pandit_booking_canonical_values CHECK ((((scheduled_end_at IS NULL) AND (scheduled_start_at IS NULL)) OR ((advance_amount = (0)::numeric) AND (NOT is_paid) AND ((payment_method)::text = 'cod'::text) AND (platform_commission_rate = (10)::numeric) AND (quoted_fee > (0)::numeric) AND (quoted_fee IS NOT NULL) AND (request_key IS NOT NULL) AND (scheduled_end_at IS NOT NULL) AND (scheduled_start_at IS NOT NULL) AND (scheduled_start_at < scheduled_end_at) AND (NOT ((request_fingerprint)::text = ''::text))))),
    CONSTRAINT pandit_booking_timestamp_order CHECK (((scheduled_start_at IS NULL) OR ((((accepted_at IS NULL) AND (hold_expires_at IS NULL)) OR ((accepted_at IS NOT NULL) AND (accepted_at < hold_expires_at) AND (hold_expires_at IS NOT NULL) AND (hold_expires_at <= scheduled_start_at))) AND ((customer_confirmed_at IS NULL) OR ((accepted_at IS NOT NULL) AND (customer_confirmed_at >= accepted_at) AND (customer_confirmed_at < hold_expires_at))) AND ((service_declared_at IS NULL) OR ((customer_confirmed_at IS NOT NULL) AND (service_declared_at >= scheduled_end_at))) AND ((completed_at IS NULL) OR ((completed_at >= service_declared_at) AND (service_declared_at IS NOT NULL))))))
);
